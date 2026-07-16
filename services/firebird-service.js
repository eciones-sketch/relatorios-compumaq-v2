/* eslint-disable @typescript-eslint/no-require-imports */
const os = require("os");
const express = require("express");
const { createNativeClient } = require("node-firebird-driver-native");

const app = express();
const port = Number(process.env.FIREBIRD_SERVICE_PORT || 4010);
app.use(express.json({ limit: "20mb" }));

const firebirdLibraryPath = os.platform() === "win32"
  ? process.env.FIREBIRD_LIB || "vendor/firebird/fbclient.dll"
  : process.env.FIREBIRD_LIB || "/usr/lib/x86_64-linux-gnu/libfbclient.so";

const defaultDatabase = process.env.FIREBIRD_DATABASE || "192.168.32.10/3050:TREINAMENTO";
const defaultUser = process.env.FIREBIRD_USER || "SYSDBA";
const defaultPassword = process.env.FIREBIRD_PASSWORD || "masterkey";

let supplierLookup = {
  initialized: false,
  tableName: null,
  nameField: null,
  columns: [],
};

function toNumber(value) {
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string") {
    const normalized = Number(value.replace(",", "."));
    return Number.isFinite(normalized) ? normalized : 0;
  }
  return 0;
}

function toIsoDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeOsStatus(value) {
  return String(value ?? "").trim();
}

function getOsStatusLabel(value) {
  return normalizeOsStatus(value) === "*" ? "Fechada" : "Aberta";
}

function buildOsStatusFilter(status) {
  const normalized = String(status ?? "todas").trim().toLowerCase();
  if (normalized === "abertas") {
    return " AND (os.STATUS IS NULL OR TRIM(os.STATUS) = '')";
  }
  if (normalized === "fechadas") {
    return " AND TRIM(COALESCE(os.STATUS, '')) = '*'";
  }
  return "";
}

function buildDbConfig(query) {
  return query.fb_host ? {
    host: query.fb_host,
    port: Number(query.fb_port || 3050),
    database: query.fb_database,
    user: query.fb_user,
    password: query.fb_password,
  } : null;
}

function getDatabaseName(dbConfig) {
  return dbConfig?.database
    ? `${dbConfig.host}/${dbConfig.port}:${dbConfig.database}`
    : defaultDatabase;
}

function normalizeMovementType(value) {
  const normalized = String(value ?? "").trim().toUpperCase();
  if (normalized === "C" || normalized.includes("CRED")) return "CREDITO";
  if (normalized === "D" || normalized.includes("DEB")) return "DEBITO";
  return null;
}

async function withAttachment(callback, dbConfig) {
  const db = dbConfig?.database
    ? `${dbConfig.host}/${dbConfig.port}:${dbConfig.database}`
    : defaultDatabase;
  const user = dbConfig?.user || defaultUser;
  const password = dbConfig?.password || defaultPassword;

  const client = createNativeClient(firebirdLibraryPath);
  try {
    const attachment = await client.connect(db, { username: user, password });
    try {
      return await callback(attachment);
    } finally {
      await attachment.disconnect();
    }
  } finally {
    await client.dispose();
  }
}

async function executeRows(sql, params = [], dbConfig) {
  return withAttachment(async (attachment) => {
    const transaction = await attachment.startTransaction();
    let resultSet;
    try {
      resultSet = await attachment.executeQuery(transaction, sql, params);
      const rows = [];
      let usedChunkedFetch = false;

      try {
        while (true) {
          const chunk = await resultSet.fetchAsObject({ fetchSize: 200 });
          usedChunkedFetch = true;
          if (!Array.isArray(chunk) || !chunk.length) break;
          rows.push(...chunk);
        }
      } catch (error) {
        const message = String(error?.message || "");
        if (!usedChunkedFetch && message.toLowerCase().includes("invalid resultset interface")) {
          const fallbackRows = await resultSet.fetchAsObject();
          if (Array.isArray(fallbackRows)) {
            rows.push(...fallbackRows);
          } else if (fallbackRows) {
            rows.push(fallbackRows);
          }
        } else {
          throw error;
        }
      }

      if (typeof resultSet.close === "function") {
        await resultSet.close();
      }
      await transaction.commit();
      return rows;
    } catch (error) {
      if (resultSet) {
        try {
          if (typeof resultSet.close === "function") {
            await resultSet.close();
          }
        } catch {
        }
      }
      await transaction.rollback();
      throw error;
    }
  }, dbConfig);
}

async function executeNonQuery(sql, params = [], dbConfig) {
  return withAttachment(async (attachment) => {
    const transaction = await attachment.startTransaction();
    try {
      await attachment.execute(transaction, sql, params);
      await transaction.commit();
      return true;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }, dbConfig);
}

async function detectClientDocumentField(dbConfig) {
  const candidates = ["CNPJ_CPF", "CPF", "CNPJ"];
  for (const fieldName of candidates) {
    try {
      await executeRows(`SELECT FIRST 1 ${fieldName} FROM CLIENTE`, [], dbConfig);
      return fieldName;
    } catch (_error) {
    }
  }
  return null;
}

async function getRelationFields(relationName, dbConfig) {
  const rows = await executeRows(
    `SELECT TRIM(RDB$FIELD_NAME) AS FIELD_NAME
     FROM RDB$RELATION_FIELDS
     WHERE TRIM(RDB$RELATION_NAME) = ?
     ORDER BY RDB$FIELD_POSITION`,
    [String(relationName).trim().toUpperCase()],
    dbConfig
  );

  return rows
    .map((row) => String(row.FIELD_NAME ?? "").trim().toUpperCase())
    .filter(Boolean);
}

function pickExistingField(fields, candidates) {
  return candidates.find((field) => fields.includes(field)) || null;
}

function normalizeLookupValue(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function parseNullableNumber(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;

  const withoutPercent = raw.replace("%", "").trim();
  const normalized = withoutPercent.match(/^-?\d{1,3}(\.\d{3})*,\d+$/)
    ? withoutPercent.replace(/\./g, "").replace(",", ".")
    : withoutPercent.replace(",", ".");

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeTaxCode(value) {
  return normalizeLookupValue(value)
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "");
}

async function detectFirstExistingRelation(candidates, dbConfig) {
  for (const relationName of candidates) {
    try {
      const rows = await executeRows(
        `SELECT FIRST 1 TRIM(RDB$RELATION_NAME) AS RELATION_NAME
         FROM RDB$RELATIONS
         WHERE TRIM(RDB$RELATION_NAME) = ?`,
        [String(relationName).trim().toUpperCase()],
        dbConfig
      );
      if (rows.length > 0) {
        return String(rows[0].RELATION_NAME ?? "").trim().toUpperCase();
      }
    } catch (_error) {
    }
  }
  return null;
}

async function initializeSupplierLookup(dbConfig) {
  if (supplierLookup.initialized && !dbConfig) {
    return supplierLookup;
  }

  const fallback = {
    initialized: true,
    tableName: "FORNECEDOR",
    nameField: null,
    columns: [],
  };

  try {
    const columns = await executeRows(
      `SELECT TRIM(RDB$FIELD_NAME) AS FIELD_NAME
       FROM RDB$RELATION_FIELDS
       WHERE TRIM(RDB$RELATION_NAME) = 'FORNECEDOR'
       ORDER BY RDB$FIELD_POSITION`,
      [],
      dbConfig
    );

    const fieldNames = columns
      .map((row) => String(row.FIELD_NAME ?? "").trim())
      .filter(Boolean);

    const nameField = ["NOME", "RAZAO", "DESCRICAO", "FANTASIA", "NOMERAZAO", "RAZAOSOCIAL"]
      .find((field) => fieldNames.includes(field)) || null;

    const resolved = {
      initialized: true,
      tableName: "FORNECEDOR",
      nameField,
      columns: fieldNames,
    };
    if (!dbConfig) {
      supplierLookup = resolved;
    }
    return resolved;
  } catch (_error) {
  }

  if (!dbConfig) {
    supplierLookup = fallback;
  }
  return fallback;
}

async function getSupplierLookup(dbConfig) {
  return initializeSupplierLookup(dbConfig);
}

async function buildFinancialSummary(startDate, endDate, dbConfig) {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);

  const contasReceberRows = await executeRows(
    `SELECT VENCIMENTO, VALORATU, SALDO
     FROM CONTARECEBER
     WHERE VENCIMENTO BETWEEN ? AND ?`,
    [start, end],
    dbConfig
  );
  const contasPagarRows = await executeRows(
    `SELECT VENCIMENTO, VALORATU, VALORAMOR
     FROM CONTAPAGAR
     WHERE VENCIMENTO BETWEEN ? AND ?`,
    [start, end],
    dbConfig
  );
  const caixaRows = await executeRows(
    `SELECT DATA, CREDITO, DEBITO
     FROM CAIXA
     WHERE DATA BETWEEN ? AND ?`,
    [start, end],
    dbConfig
  );
  const bancoRows = await executeRows(
    `SELECT DATA, CONTA, BANCO, OPERA, VALOR
     FROM MOVIBANCO
     WHERE DATA BETWEEN ? AND ?`,
    [start, end],
    dbConfig
  );

  const contasReceber = contasReceberRows.reduce(
    (acc, row) => {
      const total = toNumber(row.VALORATU);
      const aberto = toNumber(row.SALDO);
      return {
        totalContas: acc.totalContas + 1,
        totalRecebido: acc.totalRecebido + Math.max(total - aberto, 0),
        totalEmAberto: acc.totalEmAberto + aberto,
      };
    },
    { totalContas: 0, totalRecebido: 0, totalEmAberto: 0 }
  );

  const contasPagar = contasPagarRows.reduce(
    (acc, row) => {
      const total = toNumber(row.VALORATU);
      const pago = toNumber(row.VALORAMOR);
      return {
        totalContas: acc.totalContas + 1,
        totalPago: acc.totalPago + pago,
        totalEmAberto: acc.totalEmAberto + Math.max(total - pago, 0),
      };
    },
    { totalContas: 0, totalPago: 0, totalEmAberto: 0 }
  );

  const caixa = caixaRows.reduce(
    (acc, row) => {
      const entradas = toNumber(row.CREDITO);
      const saidas = toNumber(row.DEBITO);
      return {
        entradas: acc.entradas + entradas,
        saidas: acc.saidas + saidas,
        saldo: acc.saldo + entradas - saidas,
      };
    },
    { entradas: 0, saidas: 0, saldo: 0 }
  );

  const bancoGroupsMap = bancoRows.reduce((acc, row) => {
    const conta = `${String(row.BANCO ?? "")}-${String(row.CONTA ?? "SEM-CONTA")}`;
    const tipo = normalizeMovementType(row.OPERA);
    const valor = toNumber(row.VALOR);
    const current = acc[conta] ?? { conta, creditos: 0, debitos: 0, saldo: 0 };
    const creditos = tipo === "CREDITO" ? valor : 0;
    const debitos = tipo === "DEBITO" ? valor : 0;
    acc[conta] = {
      conta,
      creditos: current.creditos + creditos,
      debitos: current.debitos + debitos,
      saldo: current.saldo + creditos - debitos,
    };
    return acc;
  }, {});

  const banco = Object.values(bancoGroupsMap).reduce(
    (acc, group) => ({
      entradas: acc.entradas + group.creditos,
      saidas: acc.saidas + group.debitos,
      saldo: acc.saldo + group.saldo,
      grupos: [...acc.grupos, group],
    }),
    { entradas: 0, saidas: 0, saldo: 0, grupos: [] }
  );

  return {
    database: getDatabaseName(dbConfig),
    assumptions: [
      "CONTARECEBER: VENCIMENTO, VALORATU, SALDO",
      "CONTAPAGAR: VENCIMENTO, VALORATU, VALORAMOR",
      "CAIXA: DATA, CREDITO, DEBITO",
      "MOVIBANCO: DATA, CONTA, BANCO, OPERA, VALOR",
    ],
    structure: {
      CABENOTA: ["NOTAFISCAL", "DATAEMISSAO", "CLIENTE", "TOTALTABELA"],
      CONTARECEBER: ["CLIENTE", "VENCIMENTO", "VALORATU", "SALDO", "VALORAMOR"],
      CONTAPAGAR: ["FORNECEDOR", "VENCIMENTO", "VALORATU", "VALORAMOR"],
      CAIXA: ["DATA", "CREDITO", "DEBITO"],
      MOVIBANCO: ["DATA", "CONTA", "BANCO", "OPERA", "VALOR"],
      CLIENTE: ["CODIGO", "NOME", "CIDADE", "FONE"],
      CABEORCA: ["CODIGO", "ORCA", "CLIENTE", "DATA", "TOTAL", "VALORORCA"],
      CABEOS: ["CODIGO", "OS", "CLIENTE", "DATAENTRADA", "DATASAIDA", "TOTALOS", "RECLAMACAO1", "OBSERVACAO1", "STATUS"],
    },
    summary: {
      period: { startDate, endDate },
      contasReceber,
      contasPagar,
      caixa,
      banco: { ...banco, grupos: banco.grupos.sort((a, b) => a.conta.localeCompare(b.conta)) },
      resumoGeral: {
        entradas: contasReceber.totalRecebido + caixa.entradas + banco.entradas,
        saidas: contasPagar.totalPago + caixa.saidas + banco.saidas,
        saldo: contasReceber.totalRecebido + caixa.saldo + banco.saldo - contasPagar.totalPago,
        recebimentosPendentes: contasReceber.totalEmAberto,
        pagamentosPendentes: contasPagar.totalEmAberto,
      },
    },
  };
}

async function buildSalesDetailedByClient(startDate, endDate, dbConfig) {
  const rows = await executeRows(
    `SELECT
       n.CLIENTE,
       COALESCE(c.NOME, n.DNOME, CAST(n.CLIENTE AS VARCHAR(50))) AS CLIENTE_NOME,
       n.NUMERONOTA,
       pn.PRODUTO AS PRODUTO_CODIGO,
       COALESCE(p.DESCRICAO, pn.DESCRICAO) AS PRODUTO_DESCRICAO,
       pn.CUSTO,
       pn.PRECO,
       pn.QUANTIDADE,
       pn.VLR_TOTAL
     FROM CABENOTA n
     INNER JOIN PRODUTONOTA pn ON pn.CABENOTA = n.NOTAFISCAL
     LEFT JOIN CLIENTE c ON c.CODIGO = n.CLIENTE
     LEFT JOIN PRODUTO p ON p.CODIGO = pn.PRODUTO
     WHERE n.DATAEMISSAO BETWEEN ? AND ?
       AND n.MODELO IN (55, 65)
     ORDER BY COALESCE(c.NOME, n.DNOME, CAST(n.CLIENTE AS VARCHAR(50))), n.NUMERONOTA, pn.ITEM`,
    [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)],
    dbConfig
  );

  const groupsMap = rows.reduce((acc, row) => {
    const clientCode = String(row.CLIENTE ?? "");
    const clientName = String(row.CLIENTE_NOME ?? "Cliente não identificado");
    const key = `${clientCode}::${clientName}`;
    const itemTotal = toNumber(row.VLR_TOTAL);
    const current = acc[key] ?? {
      clienteCodigo: clientCode,
      clienteNome: clientName,
      subtotal: 0,
      itens: [],
    };

    current.itens.push({
      numeroNota: row.NUMERONOTA,
      produtoCodigo: row.PRODUTO_CODIGO,
      produtoDescricao: row.PRODUTO_DESCRICAO,
      custo: toNumber(row.CUSTO),
      preco: toNumber(row.PRECO),
      quantidade: toNumber(row.QUANTIDADE),
      valorTotal: itemTotal,
    });
    current.subtotal += itemTotal;
    acc[key] = current;
    return acc;
  }, {});

  const clientes = Object.values(groupsMap);
  return {
    rows,
    grupos: clientes,
    totals: {
      total: clientes.reduce((sum, group) => sum + group.subtotal, 0),
      count: rows.length,
      clientes: clientes.length,
    },
  };
}

async function buildSalesByPaymentMethod(startDate, endDate, dbConfig) {
  const rows = await executeRows(
    `SELECT
       n.FORMAPAGTO AS FORMAPAGTO_CODIGO,
       COALESCE(fp.DESCRICAO, 'Sem forma de pagamento') AS FORMAPAGTO_DESCRICAO,
       n.NUMERONOTA,
       n.DATAEMISSAO,
       COALESCE(c.NOME, CAST(n.CLIENTE AS VARCHAR(50))) AS CLIENTE_NOME,
       n.TOTALTABELA
     FROM CABENOTA n
     LEFT JOIN CLIENTE c ON c.CODIGO = n.CLIENTE
     LEFT JOIN FORMAPAGTO fp ON fp.CODIGO = n.FORMAPAGTO
     WHERE n.DATAEMISSAO BETWEEN ? AND ?
     ORDER BY COALESCE(fp.DESCRICAO, 'Sem forma de pagamento'), n.DATAEMISSAO, n.NUMERONOTA`,
    [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)],
    dbConfig
  );

  const groupsMap = rows.reduce((acc, row) => {
    const code = String(row.FORMAPAGTO_CODIGO ?? "");
    const description = String(row.FORMAPAGTO_DESCRICAO ?? "Sem forma de pagamento");
    const key = `${code}::${description}`;
    const total = toNumber(row.TOTALTABELA);
    const current = acc[key] ?? {
      formaPagtoCodigo: code,
      formaPagtoDescricao: description,
      subtotal: 0,
      vendas: [],
    };

    current.vendas.push({
      numeroNota: row.NUMERONOTA,
      dataEmissao: toIsoDate(row.DATAEMISSAO),
      clienteNome: row.CLIENTE_NOME,
      totalTabela: total,
    });
    current.subtotal += total;
    acc[key] = current;
    return acc;
  }, {});

  const formas = Object.values(groupsMap);
  return {
    rows,
    grupos: formas,
    totals: {
      total: formas.reduce((sum, group) => sum + group.subtotal, 0),
      count: rows.length,
      formas: formas.length,
    },
  };
}

function calculateDaysOverdue(value) {
  if (!value) return 0;
  const dueDate = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dueDate.getTime())) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  dueDate.setHours(0, 0, 0, 0);
  if (dueDate >= today) return 0;
  return Math.floor((today.getTime() - dueDate.getTime()) / 86400000);
}

async function buildSalesTotalsByPaymentMethod(startDate, endDate, dbConfig) {
  const rows = await executeRows(
    `SELECT
       fp.CODIGO AS FORMAPAGTO_CODIGO,
       COALESCE(fp.DESCRICAO, 'Sem forma de pagamento') AS FORMAPAGTO_DESCRICAO,
       SUM(COALESCE(n.TOTALTABELA, 0)) AS TOTAL
     FROM CABENOTA n
     LEFT JOIN FORMAPAGTO fp ON fp.CODIGO = n.FORMAPAGTO
     WHERE n.DATAEMISSAO BETWEEN ? AND ?
     GROUP BY fp.CODIGO, fp.DESCRICAO
     ORDER BY COALESCE(fp.DESCRICAO, 'Sem forma de pagamento')`,
    [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)],
    dbConfig
  );

  const grupos = rows.map((row) => ({
    formaPagtoCodigo: String(row.FORMAPAGTO_CODIGO ?? ""),
    formaPagtoDescricao: String(row.FORMAPAGTO_DESCRICAO ?? "Sem forma de pagamento"),
    total: toNumber(row.TOTAL),
  }));

  return {
    grupos,
    totals: {
      totalGeral: grupos.reduce((sum, group) => sum + group.total, 0),
      formas: grupos.length,
    },
  };
}

async function buildAccountsReceivableByClient(startDate, endDate, clientCode, dbConfig) {
  const params = [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)];
  let clientFilter = "";
  if (clientCode) {
    clientFilter = " AND cr.CLIENTE = ?";
    params.push(Number(clientCode));
  }

  const rows = await executeRows(
    `SELECT
       cr.CLIENTE,
       c.NOME AS CLIENTE_NOME,
       cr.DOCUMENTO,
       cr.PARCELA,
       cr.EMISSAO,
       cr.VENCIMENTO,
       cr.VALORORI,
       cr.VALORAMOR,
       cr.SALDO
     FROM CONTARECEBER cr
     LEFT JOIN CLIENTE c ON c.CODIGO = cr.CLIENTE
     WHERE cr.VENCIMENTO BETWEEN ? AND ?${clientFilter}
     ORDER BY COALESCE(c.NOME, CAST(cr.CLIENTE AS VARCHAR(50))), cr.VENCIMENTO, cr.DOCUMENTO, cr.PARCELA`,
    params,
    dbConfig
  );

  const groupsMap = rows.reduce((acc, row) => {
    const codigo = String(row.CLIENTE ?? "");
    const nome = String(row.CLIENTE_NOME ?? `Cliente ${codigo || "não identificado"}`);
    const key = `${codigo}::${nome}`;
    const valorOriginal = toNumber(row.VALORORI);
    const valorPago = toNumber(row.VALORAMOR);
    const saldo = toNumber(row.SALDO);
    const current = acc[key] ?? {
      clienteCodigo: codigo,
      clienteNome: nome,
      subtotalValorOriginal: 0,
      subtotalValorPago: 0,
      subtotalSaldo: 0,
      contas: [],
    };

    current.contas.push({
      documento: row.DOCUMENTO,
      parcela: row.PARCELA,
      emissao: toIsoDate(row.EMISSAO),
      vencimento: toIsoDate(row.VENCIMENTO),
      valorOriginal,
      diasAtraso: calculateDaysOverdue(row.VENCIMENTO),
      valorPago,
      saldo,
    });
    current.subtotalValorOriginal += valorOriginal;
    current.subtotalValorPago += valorPago;
    current.subtotalSaldo += saldo;
    acc[key] = current;
    return acc;
  }, {});

  const grupos = Object.values(groupsMap);
  return {
    grupos,
    totals: {
      totalGeral: grupos.reduce((sum, group) => sum + group.subtotalValorOriginal, 0),
      totalPago: grupos.reduce((sum, group) => sum + group.subtotalValorPago, 0),
      totalSaldo: grupos.reduce((sum, group) => sum + group.subtotalSaldo, 0),
      clientes: grupos.length,
      contas: rows.length,
    },
  };
}

async function buildAccountsPayableBySupplier(startDate, endDate, supplierCode, dbConfig) {
  const supplierInfo = await getSupplierLookup(dbConfig);
  const supplierNameSelect = supplierInfo.nameField
    ? `f.${supplierInfo.nameField} AS FORNECEDOR_NOME`
    : "CAST(NULL AS VARCHAR(255)) AS FORNECEDOR_NOME";
  const supplierNameOrder = supplierInfo.nameField
    ? `f.${supplierInfo.nameField}`
    : "CAST(cp.FORNECEDOR AS VARCHAR(50))";
  const params = [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)];
  let supplierFilter = "";
  if (supplierCode) {
    supplierFilter = " AND cp.FORNECEDOR = ?";
    params.push(Number(supplierCode));
  }

  const rows = await executeRows(
    `SELECT
       cp.FORNECEDOR,
       ${supplierNameSelect},
       cp.DOCUMENTO,
       cp.PARCELA,
       cp.EMISSAO,
       cp.VENCIMENTO,
       cp.VALOR,
       cp.VALORATU,
       cp.VALORAMOR,
       (COALESCE(cp.VALORATU, 0) - COALESCE(cp.VALORAMOR, 0)) AS SALDO
     FROM CONTAPAGAR cp
     LEFT JOIN FORNECEDOR f ON f.CODIGO = cp.FORNECEDOR
     WHERE cp.VENCIMENTO BETWEEN ? AND ?${supplierFilter}
     ORDER BY COALESCE(${supplierNameOrder}, CAST(cp.FORNECEDOR AS VARCHAR(50))), cp.VENCIMENTO, cp.DOCUMENTO, cp.PARCELA`,
    params,
    dbConfig
  );

  const groupsMap = rows.reduce((acc, row) => {
    const codigo = String(row.FORNECEDOR ?? "");
    const nome = String(row.FORNECEDOR_NOME ?? `Fornecedor ${codigo || "não identificado"}`);
    const key = `${codigo}::${nome}`;
    const valorOriginal = toNumber(row.VALOR);
    const valorPago = toNumber(row.VALORAMOR);
    const saldo = toNumber(row.SALDO);
    const current = acc[key] ?? {
      fornecedorCodigo: codigo,
      fornecedorNome: nome,
      subtotalValorOriginal: 0,
      subtotalValorPago: 0,
      subtotalSaldo: 0,
      contas: [],
    };

    current.contas.push({
      documento: row.DOCUMENTO,
      parcela: row.PARCELA,
      emissao: toIsoDate(row.EMISSAO),
      vencimento: toIsoDate(row.VENCIMENTO),
      valorOriginal,
      diasAtraso: calculateDaysOverdue(row.VENCIMENTO),
      valorPago,
      saldo,
    });
    current.subtotalValorOriginal += valorOriginal;
    current.subtotalValorPago += valorPago;
    current.subtotalSaldo += saldo;
    acc[key] = current;
    return acc;
  }, {});

  const grupos = Object.values(groupsMap);
  return {
    grupos,
    totals: {
      totalGeral: grupos.reduce((sum, group) => sum + group.subtotalValorOriginal, 0),
      totalPago: grupos.reduce((sum, group) => sum + group.subtotalValorPago, 0),
      totalSaldo: grupos.reduce((sum, group) => sum + group.subtotalSaldo, 0),
      fornecedores: grupos.length,
      contas: rows.length,
    },
  };
}

async function buildReceivedAccounts(startDate, endDate, clientCode, dateField, dbConfig) {
  const params = [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)];
  let clientFilter = "";
  if (clientCode) {
    clientFilter = " AND cr.CLIENTE = ?";
    params.push(Number(clientCode));
  }

  const rows = await executeRows(
    `SELECT
       cr.CLIENTE,
       c.NOME AS CLIENTE_NOME,
       cr.DOCUMENTO,
       cr.PARCELA,
       cr.EMISSAO,
       cr.VENCIMENTO,
       cr.VALORORI,
       cr.VALORPAGO,
       cr.DATAPAGTO,
       cr.DATABAIXA,
       cr.SALDO
     FROM CONTARECEBIDA cr
     LEFT JOIN CLIENTE c ON c.CODIGO = cr.CLIENTE
     WHERE ${dateField} BETWEEN ? AND ?${clientFilter}
     ORDER BY COALESCE(c.NOME, CAST(cr.CLIENTE AS VARCHAR(50))), ${dateField}, cr.DOCUMENTO, cr.PARCELA`,
    params,
    dbConfig
  );

  const groupsMap = rows.reduce((acc, row) => {
    const codigo = String(row.CLIENTE ?? "");
    const nome = String(row.CLIENTE_NOME ?? `Cliente ${codigo || "não identificado"}`);
    const key = `${codigo}::${nome}`;
    const valorOriginal = toNumber(row.VALORORI);
    const valorPago = toNumber(row.VALORPAGO);
    const saldo = toNumber(row.SALDO);
    const current = acc[key] ?? {
      clienteCodigo: codigo,
      clienteNome: nome,
      subtotalValorOriginal: 0,
      subtotalValorPago: 0,
      subtotalSaldo: 0,
      contas: [],
    };

    current.contas.push({
      documento: row.DOCUMENTO,
      parcela: row.PARCELA,
      emissao: toIsoDate(row.EMISSAO),
      vencimento: toIsoDate(row.VENCIMENTO),
      valorOriginal,
      valorPago,
      dataPagto: toIsoDate(row.DATAPAGTO),
      dataBaixa: toIsoDate(row.DATABAIXA),
      saldo,
    });
    current.subtotalValorOriginal += valorOriginal;
    current.subtotalValorPago += valorPago;
    current.subtotalSaldo += saldo;
    acc[key] = current;
    return acc;
  }, {});

  const grupos = Object.values(groupsMap);
  return {
    grupos,
    totals: {
      totalGeral: grupos.reduce((sum, group) => sum + group.subtotalValorOriginal, 0),
      totalPago: grupos.reduce((sum, group) => sum + group.subtotalValorPago, 0),
      totalSaldo: grupos.reduce((sum, group) => sum + group.subtotalSaldo, 0),
      clientes: grupos.length,
      contas: rows.length,
    },
  };
}

async function buildPaidAccounts(startDate, endDate, supplierCode, dbConfig) {
  const supplierInfo = await getSupplierLookup(dbConfig);
  const supplierNameSelect = supplierInfo.nameField
    ? `f.${supplierInfo.nameField} AS FORNECEDOR_NOME`
    : "CAST(NULL AS VARCHAR(255)) AS FORNECEDOR_NOME";
  const supplierNameOrder = supplierInfo.nameField
    ? `f.${supplierInfo.nameField}`
    : "CAST(p.FORNECEDOR AS VARCHAR(50))";
  const params = [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)];
  let supplierFilter = "";
  if (supplierCode) {
    supplierFilter = " AND p.FORNECEDOR = ?";
    params.push(Number(supplierCode));
  }

  const rows = await executeRows(
    `SELECT
       p.FORNECEDOR,
       ${supplierNameSelect},
       p.DOCUMENTO,
       p.PARCELA,
       p.EMISSAO,
       p.VENCIMENTO,
       p.VALOR,
       p.VALORPAGO,
       p.DATAPAGTO,
       p.SALDO
     FROM PAGTO p
     LEFT JOIN FORNECEDOR f ON f.CODIGO = p.FORNECEDOR
     WHERE p.DATAPAGTO BETWEEN ? AND ?${supplierFilter}
     ORDER BY COALESCE(${supplierNameOrder}, CAST(p.FORNECEDOR AS VARCHAR(50))), p.DATAPAGTO, p.DOCUMENTO, p.PARCELA`,
    params,
    dbConfig
  );

  const groupsMap = rows.reduce((acc, row) => {
    const codigo = String(row.FORNECEDOR ?? "");
    const nome = String(row.FORNECEDOR_NOME ?? `Fornecedor ${codigo || "não identificado"}`);
    const key = `${codigo}::${nome}`;
    const valorOriginal = toNumber(row.VALOR);
    const valorPago = toNumber(row.VALORPAGO);
    const saldo = toNumber(row.SALDO);
    const current = acc[key] ?? {
      fornecedorCodigo: codigo,
      fornecedorNome: nome,
      subtotalValorOriginal: 0,
      subtotalValorPago: 0,
      subtotalSaldo: 0,
      contas: [],
    };

    current.contas.push({
      documento: row.DOCUMENTO,
      parcela: row.PARCELA,
      emissao: toIsoDate(row.EMISSAO),
      vencimento: toIsoDate(row.VENCIMENTO),
      valorOriginal,
      valorPago,
      dataPagto: toIsoDate(row.DATAPAGTO),
      saldo,
    });
    current.subtotalValorOriginal += valorOriginal;
    current.subtotalValorPago += valorPago;
    current.subtotalSaldo += saldo;
    acc[key] = current;
    return acc;
  }, {});

  const grupos = Object.values(groupsMap);
  return {
    grupos,
    totals: {
      totalGeral: grupos.reduce((sum, group) => sum + group.subtotalValorOriginal, 0),
      totalPago: grupos.reduce((sum, group) => sum + group.subtotalValorPago, 0),
      totalSaldo: grupos.reduce((sum, group) => sum + group.subtotalSaldo, 0),
      fornecedores: grupos.length,
      contas: rows.length,
    },
  };
}

async function buildSalesByClientAndPaymentMethod(startDate, endDate, formaPagto, dbConfig) {
  const params = [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)];
  let paymentFilter = "";
  if (formaPagto) {
    paymentFilter = " AND n.FORMAPAGTO = ?";
    params.push(Number(formaPagto));
  }

  const rows = await executeRows(
    `SELECT
       n.CLIENTE,
       COALESCE(c.NOME, CAST(n.CLIENTE AS VARCHAR(50))) AS CLIENTE_NOME,
       n.NUMERONOTA,
       n.TOTALCUSTO,
       n.TOTALTABELA,
       n.DATAEMISSAO,
       (
         SELECT FIRST 1 cr.VENCIMENTO
         FROM CONTARECEBER cr
         WHERE cr.CLIENTE = n.CLIENTE
           AND cr.VENCIMENTO >= n.DATAEMISSAO
         ORDER BY cr.VENCIMENTO
       ) AS VENCIMENTO
     FROM CABENOTA n
     LEFT JOIN CLIENTE c ON c.CODIGO = n.CLIENTE
     WHERE n.DATAEMISSAO BETWEEN ? AND ?${paymentFilter}
     ORDER BY COALESCE(c.NOME, CAST(n.CLIENTE AS VARCHAR(50))), n.DATAEMISSAO, n.NUMERONOTA`,
    params,
    dbConfig
  );

  const groupsMap = rows.reduce((acc, row) => {
    const clientCode = String(row.CLIENTE ?? "");
    const clientName = String(row.CLIENTE_NOME ?? "Cliente não identificado");
    const key = `${clientCode}::${clientName}`;
    const totalTabela = toNumber(row.TOTALTABELA);
    const totalCusto = toNumber(row.TOTALCUSTO);
    const current = acc[key] ?? {
      clienteCodigo: clientCode,
      clienteNome: clientName,
      subtotal: 0,
      subtotalCusto: 0,
      notas: [],
    };

    current.notas.push({
      numeroNota: row.NUMERONOTA,
      clienteNome: clientName,
      totalCusto,
      totalTabela,
      dataEmissao: toIsoDate(row.DATAEMISSAO),
      vencimento: toIsoDate(row.VENCIMENTO),
    });
    current.subtotal += totalTabela;
    current.subtotalCusto += totalCusto;
    acc[key] = current;
    return acc;
  }, {});

  const clientes = Object.values(groupsMap);
  return {
    rows,
    grupos: clientes,
    totals: {
      total: clientes.reduce((sum, group) => sum + group.subtotal, 0),
      totalCusto: clientes.reduce((sum, group) => sum + group.subtotalCusto, 0),
      count: rows.length,
      clientes: clientes.length,
    },
  };
}

async function buildOsByPeriod(startDate, endDate, status, dbConfig) {
  const params = [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)];
  const statusFilter = buildOsStatusFilter(status);

  const rows = await executeRows(
    `SELECT
       os.CODIGO,
       os.OS,
       os.CLIENTE,
       COALESCE(c.NOME, CAST(os.CLIENTE AS VARCHAR(50)), 'Cliente não identificado') AS CLIENTE_NOME,
       os.DATAENTRADA,
       os.DATASAIDA,
       os.STATUS,
       os.VEICULO,
       os.TOTALOS,
       po.PRODUTO,
       COALESCE(p.DESCRICAO, po.DESCRICAO) AS ITEM_DESCRICAO,
       po.QUANTIDADE,
       po.PRECO,
       po.CUSTO,
       po.TIPO
     FROM CABEOS os
     LEFT JOIN CLIENTE c ON c.CODIGO = os.CLIENTE
     LEFT JOIN PRODUTOOS po ON po.OS = os.CODIGO
     LEFT JOIN PRODUTO p ON p.CODIGO = po.PRODUTO
     WHERE os.DATAENTRADA BETWEEN ? AND ?${statusFilter}
     ORDER BY COALESCE(c.NOME, CAST(os.CLIENTE AS VARCHAR(50)), 'Cliente não identificado'),
              os.DATAENTRADA,
              os.OS,
              po.CODIGO`,
    params,
    dbConfig
  );

  const clientsMap = rows.reduce((acc, row) => {
    const clientCode = String(row.CLIENTE ?? "");
    const clientName = String(row.CLIENTE_NOME ?? "Cliente não identificado");
    const clientKey = `${clientCode}::${clientName}`;
    const osKey = String(row.CODIGO ?? row.OS ?? "");

    const currentClient = acc[clientKey] ?? {
      clienteCodigo: clientCode,
      clienteNome: clientName,
      subtotal: 0,
      ordens: {},
    };

    if (!currentClient.ordens[osKey]) {
      currentClient.ordens[osKey] = {
        codigo: row.CODIGO,
        numeroOs: row.OS,
        dataEntrada: toIsoDate(row.DATAENTRADA),
        dataSaida: toIsoDate(row.DATASAIDA),
        status: normalizeOsStatus(row.STATUS),
        statusLabel: getOsStatusLabel(row.STATUS),
        veiculo: row.VEICULO ?? "",
        totalOs: toNumber(row.TOTALOS),
        itens: [],
      };
      currentClient.subtotal += toNumber(row.TOTALOS);
    }

    if (row.ITEM_DESCRICAO || row.PRODUTO || row.QUANTIDADE || row.PRECO || row.CUSTO) {
      currentClient.ordens[osKey].itens.push({
        produtoCodigo: row.PRODUTO,
        descricao: row.ITEM_DESCRICAO ?? row.DESCRICAO ?? "",
        quantidade: toNumber(row.QUANTIDADE),
        preco: toNumber(row.PRECO),
        custo: toNumber(row.CUSTO),
        tipo: String(row.TIPO ?? "").trim(),
      });
    }

    acc[clientKey] = currentClient;
    return acc;
  }, {});

  const grupos = Object.values(clientsMap).map((client) => ({
    clienteCodigo: client.clienteCodigo,
    clienteNome: client.clienteNome,
    subtotal: client.subtotal,
    ordens: Object.values(client.ordens),
  }));

  return {
    grupos,
    totals: {
      totalGeral: grupos.reduce((sum, group) => sum + group.subtotal, 0),
      clientes: grupos.length,
      ordens: grupos.reduce((sum, group) => sum + group.ordens.length, 0),
    },
  };
}

async function buildOsRanking(startDate, endDate, dbConfig) {
  const rows = await executeRows(
    `SELECT
       po.PRODUTO,
       COALESCE(p.DESCRICAO, po.DESCRICAO) AS DESCRICAO,
       po.TIPO,
       SUM(COALESCE(po.QUANTIDADE, 0)) AS QUANTIDADE_TOTAL,
       AVG(COALESCE(po.CUSTO, 0)) AS CUSTO_UNITARIO,
       AVG(COALESCE(po.PRECO, 0)) AS PRECO_UNITARIO,
       SUM(COALESCE(po.CUSTO, 0) * COALESCE(po.QUANTIDADE, 0)) AS CUSTO_TOTAL,
       SUM(COALESCE(po.PRECO, 0) * COALESCE(po.QUANTIDADE, 0)) AS VENDA_TOTAL
     FROM PRODUTOOS po
     INNER JOIN CABEOS os ON os.CODIGO = po.OS
     LEFT JOIN PRODUTO p ON p.CODIGO = po.PRODUTO
     WHERE os.DATAENTRADA BETWEEN ? AND ?
       AND TRIM(COALESCE(os.STATUS, '')) = '*'
     GROUP BY po.PRODUTO, COALESCE(p.DESCRICAO, po.DESCRICAO), po.TIPO
     ORDER BY SUM(COALESCE(po.QUANTIDADE, 0)) DESC, COALESCE(p.DESCRICAO, po.DESCRICAO)`,
    [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)],
    dbConfig
  );

  const normalizedRows = rows.map((row) => ({
    produtoCodigo: row.PRODUTO,
    descricao: row.DESCRICAO ?? "",
    tipo: String(row.TIPO ?? "").trim(),
    quantidadeTotal: toNumber(row.QUANTIDADE_TOTAL),
    custoUnitario: toNumber(row.CUSTO_UNITARIO),
    precoUnitario: toNumber(row.PRECO_UNITARIO),
    custoTotal: toNumber(row.CUSTO_TOTAL),
    vendaTotal: toNumber(row.VENDA_TOTAL),
  }));

  const isService = (tipo) => {
    const normalized = String(tipo ?? "").trim().toUpperCase();
    return normalized.startsWith("S") || normalized.includes("SERV");
  };

  const servicos = normalizedRows.filter((row) => isService(row.tipo));
  const produtos = normalizedRows.filter((row) => !isService(row.tipo));

  return {
    servicos,
    produtos,
    totals: {
      totalCustoServicos: servicos.reduce((sum, item) => sum + item.custoTotal, 0),
      totalVendaServicos: servicos.reduce((sum, item) => sum + item.vendaTotal, 0),
      totalCustoPecas: produtos.reduce((sum, item) => sum + item.custoTotal, 0),
      totalVendaPecas: produtos.reduce((sum, item) => sum + item.vendaTotal, 0),
      totalGeral: normalizedRows.reduce((sum, item) => sum + item.vendaTotal, 0),
    },
  };
}

async function buildProductSalesRanking(startDate, endDate, dbConfig, sortDirection = "DESC") {
  const normalizedDirection = String(sortDirection).toUpperCase() === "ASC" ? "ASC" : "DESC";
  const rows = await executeRows(
    `SELECT
       p.CODIGO,
       p.DESCRICAO,
       SUM(pn.QUANTIDADE) AS QTD_VENDIDA,
       p.PRECOMPRA AS CUSTO,
       p.PRECOVENDA AS PRECO_VENDA,
       SUM(pn.VLR_TOTAL) AS TOTAL_VENDIDO
     FROM PRODUTONOTA pn
     INNER JOIN CABENOTA cn ON pn.CABENOTA = cn.NOTAFISCAL
     INNER JOIN PRODUTO p ON pn.PRODUTO = p.CODIGO
     WHERE cn.DATAEMISSAO BETWEEN ? AND ?
     GROUP BY p.CODIGO, p.DESCRICAO, p.PRECOMPRA, p.PRECOVENDA
     ORDER BY QTD_VENDIDA ${normalizedDirection}, p.DESCRICAO`,
    [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)],
    dbConfig
  );

  const items = rows.map((row) => ({
    codigo: row.CODIGO,
    descricao: row.DESCRICAO ?? "",
    quantidadeVendida: toNumber(row.QTD_VENDIDA),
    custoUnitario: toNumber(row.CUSTO),
    precoVenda: toNumber(row.PRECO_VENDA),
    totalVendido: toNumber(row.TOTAL_VENDIDO),
  }));

  return {
    items,
    totals: {
      quantidadeTotal: items.reduce((sum, item) => sum + item.quantidadeVendida, 0),
      valorTotal: items.reduce((sum, item) => sum + item.totalVendido, 0),
      produtos: items.length,
    },
  };
}

async function buildProductMovementReport(startDate, endDate, dbConfig) {
  const produtoFields = await getRelationFields("PRODUTO", dbConfig);
  const cabEntradaFields = await getRelationFields("CABENTRADA", dbConfig);
  const proEntradaFields = await getRelationFields("PROENTRADA", dbConfig);
  const cabeNotaFields = await getRelationFields("CABENOTA", dbConfig);
  const produtoNotaFields = await getRelationFields("PRODUTONOTA", dbConfig);

  const entradaDateField = pickExistingField(cabEntradaFields, ["DATAENTRADA", "DATA", "DATAEMISSAO", "EMISSAO"]);
  const entradaHeaderKey = pickExistingField(cabEntradaFields, ["NOTAFISCAL", "CODIGO", "LANCAMENTO", "NUMERO", "ID"]);
  const entradaDetailHeaderKey = pickExistingField(proEntradaFields, ["CABENTRADA", "NOTAFISCAL", "CODIGO", "LANCAMENTO", "ID"]);
  const entradaProductField = pickExistingField(proEntradaFields, ["PRODUTO", "CODPRODUTO", "CODIGO"]);
  const entradaQtyField = pickExistingField(proEntradaFields, ["QUANTIDADE", "QTD", "QTDE"]);
  const entradaTotalField = pickExistingField(proEntradaFields, ["VLR_TOTAL", "TOTAL", "VALORTOTAL", "VALOR_TOTAL"]);
  const entradaCostField = pickExistingField(proEntradaFields, ["PRECO", "CUSTO", "VALORUNITARIO", "VALOR_UNITARIO", "UNITARIO"]);

  const vendaDateField = pickExistingField(cabeNotaFields, ["DATAEMISSAO", "DATA", "EMISSAO"]);
  const vendaHeaderKey = pickExistingField(cabeNotaFields, ["NOTAFISCAL", "CODIGO", "NUMERO", "ID"]);
  const vendaDetailHeaderKey = pickExistingField(produtoNotaFields, ["CABENOTA", "NOTAFISCAL", "CODIGO", "ID"]);
  const vendaProductField = pickExistingField(produtoNotaFields, ["PRODUTO", "CODPRODUTO", "CODIGO"]);
  const vendaQtyField = pickExistingField(produtoNotaFields, ["QUANTIDADE", "QTD", "QTDE"]);
  const vendaTotalField = pickExistingField(produtoNotaFields, ["VLR_TOTAL", "TOTAL", "VALORTOTAL", "VALOR_TOTAL"]);

  if (!entradaDateField || !entradaHeaderKey || !entradaDetailHeaderKey || !entradaProductField || !entradaQtyField) {
    throw new Error("Estrutura de entrada de produtos não encontrada nas tabelas CABENTRADA/PROENTRADA.");
  }

  if (!vendaDateField || !vendaHeaderKey || !vendaDetailHeaderKey || !vendaProductField || !vendaQtyField) {
    throw new Error("Estrutura de saída de produtos não encontrada nas tabelas CABENOTA/PRODUTONOTA.");
  }

  const produtoCostField = pickExistingField(produtoFields, ["PRECOMPRA", "PRECOCOMPRA", "CUSTO"]);
  const produtoSaleField = pickExistingField(produtoFields, ["PRECOVENDA", "PRECO_VENDA", "PVENDA"]);
  const produtoStockField = pickExistingField(produtoFields, ["ESTOQUE", "QTDESTOQUE", "SALDO"]);

  const entradaTotalExpression = entradaTotalField
    ? `COALESCE(pe.${entradaTotalField}, 0)`
    : `COALESCE(pe.${entradaQtyField}, 0) * COALESCE(${entradaCostField ? `pe.${entradaCostField}` : (produtoCostField ? `prod.${produtoCostField}` : "0")}, 0)`;

  const entradaCostExpression = entradaCostField
    ? `COALESCE(pe.${entradaCostField}, ${produtoCostField ? `prod.${produtoCostField}` : "0"}, 0)`
    : `COALESCE(${produtoCostField ? `prod.${produtoCostField}` : "0"}, 0)`;
  const vendaTotalExpression = vendaTotalField
    ? `COALESCE(pn.${vendaTotalField}, 0)`
    : `COALESCE(pn.${vendaQtyField}, 0) * COALESCE(${produtoSaleField ? `prod.${produtoSaleField}` : "0"}, 0)`;

  const rows = await executeRows(
    `SELECT
       p.CODIGO,
       p.DESCRICAO,
       ${produtoCostField ? `p.${produtoCostField}` : "0"} AS PRECOMPRA,
       ${produtoSaleField ? `p.${produtoSaleField}` : "0"} AS PRECOVENDA,
       ${produtoStockField ? `p.${produtoStockField}` : "0"} AS ESTOQUE,
       COALESCE(ent.ENTRADA_QTD, 0) AS ENTRADA_QTD,
       COALESCE(ent.ENTRADA_TOTAL, 0) AS ENTRADA_TOTAL,
       COALESCE(saida.SAIDA_QTD, 0) AS SAIDA_QTD,
       COALESCE(saida.SAIDA_TOTAL, 0) AS SAIDA_TOTAL
     FROM PRODUTO p
     LEFT JOIN (
       SELECT
         pe.${entradaProductField} AS PRODUTO,
         SUM(COALESCE(pe.${entradaQtyField}, 0)) AS ENTRADA_QTD,
         SUM(${entradaTotalExpression}) AS ENTRADA_TOTAL,
         AVG(${entradaCostExpression}) AS PRECO_COMPRA_PERIODO
       FROM PROENTRADA pe
       INNER JOIN CABENTRADA ce ON pe.${entradaDetailHeaderKey} = ce.${entradaHeaderKey}
       LEFT JOIN PRODUTO prod ON prod.CODIGO = pe.${entradaProductField}
       WHERE ce.${entradaDateField} BETWEEN ? AND ?
       GROUP BY pe.${entradaProductField}
     ) ent ON ent.PRODUTO = p.CODIGO
     LEFT JOIN (
       SELECT
         pn.${vendaProductField} AS PRODUTO,
         SUM(COALESCE(pn.${vendaQtyField}, 0)) AS SAIDA_QTD,
         SUM(${vendaTotalExpression}) AS SAIDA_TOTAL
       FROM PRODUTONOTA pn
       INNER JOIN CABENOTA cn ON pn.${vendaDetailHeaderKey} = cn.${vendaHeaderKey}
       LEFT JOIN PRODUTO prod ON prod.CODIGO = pn.${vendaProductField}
       WHERE cn.${vendaDateField} BETWEEN ? AND ?
       GROUP BY pn.${vendaProductField}
     ) saida ON saida.PRODUTO = p.CODIGO
     WHERE COALESCE(ent.ENTRADA_QTD, 0) > 0 OR COALESCE(saida.SAIDA_QTD, 0) > 0
     ORDER BY p.DESCRICAO`,
    [
      new Date(`${startDate}T00:00:00`),
      new Date(`${endDate}T23:59:59`),
      new Date(`${startDate}T00:00:00`),
      new Date(`${endDate}T23:59:59`),
    ],
    dbConfig
  );

  const items = rows.map((row) => {
    const entrada = toNumber(row.ENTRADA_QTD);
    const saida = toNumber(row.SAIDA_QTD);
    const saldo = entrada - saida;
    const precoCompra = toNumber(row.PRECOMPRA);
    const precoVenda = toNumber(row.PRECOVENDA);

    return {
      codigo: row.CODIGO,
      descricao: row.DESCRICAO ?? "",
      entrada,
      saida,
      saldo,
      saldoAtual: toNumber(row.ESTOQUE),
      precoCompra,
      precoVenda,
      totalCompra: toNumber(row.ENTRADA_TOTAL) || entrada * precoCompra,
      totalVenda: toNumber(row.SAIDA_TOTAL) || saida * precoVenda,
    };
  });

  return {
    items,
    totals: {
      entradaTotal: items.reduce((sum, item) => sum + item.entrada, 0),
      saidaTotal: items.reduce((sum, item) => sum + item.saida, 0),
      saldoTotal: items.reduce((sum, item) => sum + item.saldo, 0),
      saldoAtualTotal: items.reduce((sum, item) => sum + item.saldoAtual, 0),
      totalGeralCompra: items.reduce((sum, item) => sum + item.totalCompra, 0),
      totalGeralVenda: items.reduce((sum, item) => sum + item.totalVenda, 0),
      produtos: items.length,
    },
  };
}

async function buildCashClosingByOperator(startDate, endDate, operador, dbConfig) {
  const retiradaCaixaFields = await getRelationFields("RETIRACAIXA", dbConfig);
  const supriCaixaFields = await getRelationFields("SUPRICAIXA", dbConfig);
  const faturaVendaFields = await getRelationFields("FATURAVENDA", dbConfig);
  const caixaFields = await getRelationFields("CAIXA", dbConfig);
  const contaRecebidaFields = await getRelationFields("CONTARECEBIDA", dbConfig);
  const cabeNotaFields = await getRelationFields("CABENOTA", dbConfig);
  const usuariosRelationName = await detectFirstExistingRelation(["USUARIOS", "USUARIO"], dbConfig);
  const usuariosFields = usuariosRelationName ? await getRelationFields(usuariosRelationName, dbConfig) : [];

  const retiradaOperadorCaixaField = pickExistingField(retiradaCaixaFields, ["OPERADORCAIXA", "OPERADOR_CAIXA", "OPERADOR"]);
  const retiradaOperadorField = pickExistingField(retiradaCaixaFields, ["OPERADOR", "OPERADORCAIXA", "OPERADOR_CAIXA"]);
  const retiradaTerminalField = pickExistingField(retiradaCaixaFields, ["TERMINAL", "TERIMINAL", "CAIXA"]);
  const retiradaHistoricoField = pickExistingField(retiradaCaixaFields, ["HISTORICO", "HISTORIO", "OBSERVACAO", "OBS"]);
  const retiradaValorField = pickExistingField(retiradaCaixaFields, ["VALOR", "VALORPAGO"]);
  const retiradaModuloField = pickExistingField(retiradaCaixaFields, ["MODULO"]);

  const suprimentoOperadorCaixaField = pickExistingField(supriCaixaFields, ["OPERADORCAIXA", "OPERADOR_CAIXA", "OPERADOR"]);
  const suprimentoOperadorField = pickExistingField(supriCaixaFields, ["OPERADOR", "OPERADORCAIXA", "OPERADOR_CAIXA"]);
  const suprimentoTerminalField = pickExistingField(supriCaixaFields, ["TERMINAL", "TERIMINAL", "CAIXA"]);
  const suprimentoHistoricoField = pickExistingField(supriCaixaFields, ["HISTORICO", "HISTORIO", "OBSERVACAO", "OBS"]);
  const suprimentoValorField = pickExistingField(supriCaixaFields, ["VALOR", "VALORPAGO"]);
  const suprimentoModuloField = pickExistingField(supriCaixaFields, ["MODULO"]);

  const faturaOperadorField = pickExistingField(faturaVendaFields, ["OPERADOR", "OPERADORCAIXA", "OPERADOR_CAIXA"]);
  const faturaDocumentoField = pickExistingField(faturaVendaFields, ["DOCUMENTO", "NOTAFISCAL", "CODIGO"]);
  const faturaHistoricoField = pickExistingField(faturaVendaFields, ["HISTORICO", "HISTORIO", "OBSERVACAO", "OBS"]);
  const faturaValorField = pickExistingField(faturaVendaFields, ["VALOR", "VALORPAGO", "VALORATU"]);
  const faturaClienteField = pickExistingField(faturaVendaFields, ["CLIENTE"]);
  const faturaFormaPagtoField = pickExistingField(faturaVendaFields, ["FORMAPAGTO"]);

  const caixaOperadorField = pickExistingField(caixaFields, ["OPERADOR", "OPERADORCAIXA", "OPERADOR_CAIXA"]);
  const caixaCliForField = pickExistingField(caixaFields, ["CLIFOR", "CLIENTE"]);
  const caixaDocumentoField = pickExistingField(caixaFields, ["DOCUMENTO", "CODIGO"]);
  const caixaFormaPagtoField = pickExistingField(caixaFields, ["FORMAPAGTO"]);
  const caixaCreditoField = pickExistingField(caixaFields, ["CREDITO"]);
  const caixaDebitoField = pickExistingField(caixaFields, ["DEBITO"]);
  const caixaModuloField = pickExistingField(caixaFields, ["MODULO"]);

  const contaRecebidaOperadorField = pickExistingField(contaRecebidaFields, ["OPERADOR", "OPERADORCAIXA", "OPERADOR_CAIXA"]);
  const contaRecebidaCaixaField = pickExistingField(contaRecebidaFields, ["CAIXA", "TERMINAL"]);
  const contaRecebidaClienteField = pickExistingField(contaRecebidaFields, ["CLIENTE"]);
  const contaRecebidaDocumentoField = pickExistingField(contaRecebidaFields, ["DOCUMENTO", "CODIGO"]);
  const contaRecebidaFormaPagtoField = pickExistingField(contaRecebidaFields, ["FORMAPAGTO"]);
  const contaRecebidaValorPagoField = pickExistingField(contaRecebidaFields, ["VALORPAGO", "VALORATU", "VALORORI", "VALOR"]);

  const notaOperadorField = pickExistingField(cabeNotaFields, ["OPERADOR", "OPERADORCAIXA", "OPERADOR_CAIXA"]);
  const notaTerminalField = pickExistingField(cabeNotaFields, ["TERMINAL", "CAIXA"]);
  const notaClienteField = pickExistingField(cabeNotaFields, ["CLIENTE"]);
  const notaNumeroField = pickExistingField(cabeNotaFields, ["NUMERONOTA", "NOTAFISCAL", "CODIGO"]);
  const notaFormaPagtoField = pickExistingField(cabeNotaFields, ["FORMAPAGTO"]);
  const notaTotalField = pickExistingField(cabeNotaFields, ["TOTALTABELA", "VLR_PRODUTOA", "VL_CONTABEL"]);
  const notaTrocoField = pickExistingField(cabeNotaFields, ["TROCO"]);
  const notaModeloField = pickExistingField(cabeNotaFields, ["MODELO"]);
  const notaHistoricoField = pickExistingField(cabeNotaFields, ["OBSERVAO1", "OBSERVACAO1", "OBS"]);

  const usuarioCodigoField = pickExistingField(usuariosFields, ["CODIGO", "ID", "CODUSUARIO"]);
  const usuarioNomeField = pickExistingField(usuariosFields, ["NOME", "USUARIO", "LOGIN", "NOMECOMPLETO", "NOMEUSUARIO", "DESCRICAO"]);

  const retiradaDataHoraExpr = retiradaCaixaFields.includes("DATAHORA")
    ? "r.DATAHORA"
    : "CAST(r.DATA AS TIMESTAMP)";
  const suprimentoDataHoraExpr = supriCaixaFields.includes("DATAHORA")
    ? "s.DATAHORA"
    : "CAST(s.DATA AS TIMESTAMP)";
  const faturaDataHoraExpr = faturaVendaFields.includes("DATAHORA")
    ? "fv.DATAHORA"
    : "CAST(fv.EMISSAO AS TIMESTAMP)";
  const caixaDataHoraExpr = caixaFields.includes("DATAHORA")
    ? "cx.DATAHORA"
    : "CAST(cx.DATA AS TIMESTAMP)";
  const contaRecebidaDataHoraExpr = contaRecebidaFields.includes("DATAHORA")
    ? "cr.DATAHORA"
    : "CAST(cr.DATABAIXA AS TIMESTAMP)";
  const notaDataHoraExpr = "CAST(COALESCE(n.DATASAIDA, n.DATAEMISSAO) AS TIMESTAMP)";
  const caixaHistoricoExpr = caixaFields.includes("OBSERVACAO")
    ? "COALESCE(TRIM(cx.HISTORICO), TRIM(cx.OBSERVACAO), 'MOVIMENTO CAIXA')"
    : "COALESCE(TRIM(cx.HISTORICO), 'MOVIMENTO CAIXA')";
  const contaRecebidaHistoricoExpr = contaRecebidaFields.includes("OBSERVAO")
    ? "COALESCE(TRIM(cr.OBSERVAO), 'CONTA RECEBIDA')"
    : contaRecebidaFields.includes("OBSERVACAO")
      ? "COALESCE(TRIM(cr.OBSERVACAO), 'CONTA RECEBIDA')"
      : contaRecebidaFields.includes("OBS")
        ? "COALESCE(TRIM(cr.OBS), 'CONTA RECEBIDA')"
        : "'CONTA RECEBIDA'";
  const notaHistoricoExpr = notaHistoricoField
    ? `COALESCE(TRIM(n.${notaHistoricoField}), 'VENDA NFC-E/NF-E')`
    : "'VENDA NFC-E/NF-E'";

  const dateParams = [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T23:59:59`)];
  const usuariosRows = usuariosRelationName && usuarioCodigoField && usuarioNomeField
    ? await executeRows(
      `SELECT
         TRIM(CAST(${usuarioCodigoField} AS VARCHAR(20))) AS CODIGO,
         TRIM(CAST(${usuarioNomeField} AS VARCHAR(120))) AS NOME
       FROM ${usuariosRelationName}
       ORDER BY ${usuarioNomeField}`,
      [],
      dbConfig
    )
    : [];
  const usuariosMap = usuariosRows.reduce((acc, row) => {
    const codigo = String(row.CODIGO ?? "").trim();
    const nome = String(row.NOME ?? "").trim();
    if (codigo && nome) {
      acc.byCode[codigo] = nome;
      acc.byName[nome.toUpperCase()] = nome;
    }
    return acc;
  }, { byCode: {}, byName: {} });

  const normalizeOperatorName = (value) => {
    const raw = String(value ?? "").trim();
    if (!raw) return "SEM OPERADOR";
    return usuariosMap.byCode[raw] || usuariosMap.byName[raw.toUpperCase()] || raw;
  };
  const safeExecuteReportQuery = async (label, sql) => {
    try {
      return await executeRows(sql, dateParams, dbConfig);
    } catch (error) {
      console.error(`[fechamento-caixa-operador] Falha na consulta ${label}:`, error?.message || error);
      return [];
    }
  };

  const operadorSelecionadoNome = operador ? normalizeOperatorName(operador) : "";

  const retiradaRows = await safeExecuteReportQuery(
    "RETIRACAIXA",
    `SELECT
       'RETIRADA' AS ORIGEM,
       'RETIRADAS' AS CATEGORIA,
       ${retiradaDataHoraExpr} AS DATAHORA_EVENTO,
       TRIM(COALESCE(${retiradaOperadorCaixaField ? `CAST(r.${retiradaOperadorCaixaField} AS VARCHAR(60))` : "''"}, ${retiradaOperadorField ? `CAST(r.${retiradaOperadorField} AS VARCHAR(60))` : "''"})) AS OPERADOR_CAIXA,
       TRIM(${retiradaOperadorField ? `CAST(r.${retiradaOperadorField} AS VARCHAR(60))` : "''"}) AS OPERADOR_LANCAMENTO,
       TRIM(${retiradaTerminalField ? `CAST(r.${retiradaTerminalField} AS VARCHAR(30))` : "''"}) AS TERMINAL,
       CAST(NULL AS INTEGER) AS CLIENTE_CODIGO,
       'RETIRADA DE CAIXA' AS CLIENTE_NOME,
       CAST(r.CODIGO AS VARCHAR(30)) AS DOCUMENTO,
       'DINHEIRO' AS FORMA_PAGAMENTO,
       COALESCE(${retiradaValorField ? `r.${retiradaValorField}` : "0"}, 0) AS DEBITO,
       CAST(0 AS NUMERIC(18,2)) AS CREDITO,
       CAST(0 AS NUMERIC(18,2)) AS TROCO,
       COALESCE(TRIM(${retiradaHistoricoField ? `CAST(r.${retiradaHistoricoField} AS VARCHAR(120))` : "''"}), 'RETIRADA') AS HISTORICO
     FROM RETIRACAIXA r
     WHERE ${retiradaDataHoraExpr} BETWEEN ? AND ?
       ${retiradaModuloField ? `AND TRIM(COALESCE(CAST(r.${retiradaModuloField} AS VARCHAR(10)), '')) = 'FC'` : ""}
     ORDER BY ${retiradaDataHoraExpr}, r.CODIGO`,
  );

  const suprimentoRows = await safeExecuteReportQuery(
    "SUPRICAIXA",
    `SELECT
       'SUPRIMENTO' AS ORIGEM,
       'SUPRIMENTOS' AS CATEGORIA,
       ${suprimentoDataHoraExpr} AS DATAHORA_EVENTO,
       TRIM(COALESCE(${suprimentoOperadorCaixaField ? `CAST(s.${suprimentoOperadorCaixaField} AS VARCHAR(60))` : "''"}, ${suprimentoOperadorField ? `CAST(s.${suprimentoOperadorField} AS VARCHAR(60))` : "''"})) AS OPERADOR_CAIXA,
       TRIM(${suprimentoOperadorField ? `CAST(s.${suprimentoOperadorField} AS VARCHAR(60))` : "''"}) AS OPERADOR_LANCAMENTO,
       TRIM(${suprimentoTerminalField ? `CAST(s.${suprimentoTerminalField} AS VARCHAR(30))` : "''"}) AS TERMINAL,
       CAST(NULL AS INTEGER) AS CLIENTE_CODIGO,
       'SUPRIMENTO DE CAIXA' AS CLIENTE_NOME,
       CAST(s.CODIGO AS VARCHAR(30)) AS DOCUMENTO,
       'DINHEIRO' AS FORMA_PAGAMENTO,
       CAST(0 AS NUMERIC(18,2)) AS DEBITO,
       COALESCE(${suprimentoValorField ? `s.${suprimentoValorField}` : "0"}, 0) AS CREDITO,
       CAST(0 AS NUMERIC(18,2)) AS TROCO,
       COALESCE(TRIM(${suprimentoHistoricoField ? `CAST(s.${suprimentoHistoricoField} AS VARCHAR(120))` : "''"}), 'SUPRIMENTO') AS HISTORICO
     FROM SUPRICAIXA s
     WHERE ${suprimentoDataHoraExpr} BETWEEN ? AND ?
       ${suprimentoModuloField ? `AND TRIM(COALESCE(CAST(s.${suprimentoModuloField} AS VARCHAR(10)), '')) = 'FC'` : ""}
     ORDER BY ${suprimentoDataHoraExpr}, s.CODIGO`,
  );

  const faturaRows = await safeExecuteReportQuery(
    "FATURAVENDA",
    `SELECT
       'FATURA' AS ORIGEM,
       'VENDAS FATURADAS' AS CATEGORIA,
       ${faturaDataHoraExpr} AS DATAHORA_EVENTO,
       TRIM(${faturaOperadorField ? `CAST(fv.${faturaOperadorField} AS VARCHAR(60))` : "''"}) AS OPERADOR_CAIXA,
       TRIM(${faturaOperadorField ? `CAST(fv.${faturaOperadorField} AS VARCHAR(60))` : "''"}) AS OPERADOR_LANCAMENTO,
       CAST(NULL AS VARCHAR(30)) AS TERMINAL,
       ${faturaClienteField ? `fv.${faturaClienteField}` : "CAST(NULL AS INTEGER)"} AS CLIENTE_CODIGO,
       COALESCE(TRIM(c.NOME), 'CONSUMIDOR') AS CLIENTE_NOME,
       CAST(${faturaDocumentoField ? `fv.${faturaDocumentoField}` : "fv.CODIGO"} AS VARCHAR(30)) AS DOCUMENTO,
       COALESCE(TRIM(fp.DESCRICAO), 'SEM FORMA') AS FORMA_PAGAMENTO,
       CAST(0 AS NUMERIC(18,2)) AS DEBITO,
       COALESCE(${faturaValorField ? `fv.${faturaValorField}` : "0"}, 0) AS CREDITO,
       CAST(0 AS NUMERIC(18,2)) AS TROCO,
       COALESCE(TRIM(${faturaHistoricoField ? `CAST(fv.${faturaHistoricoField} AS VARCHAR(120))` : "''"}), 'VENDA FATURADA') AS HISTORICO
     FROM FATURAVENDA fv
     LEFT JOIN CLIENTE c ON c.CODIGO = ${faturaClienteField ? `fv.${faturaClienteField}` : "NULL"}
     LEFT JOIN FORMAPAGTO fp ON fp.CODIGO = ${faturaFormaPagtoField ? `fv.${faturaFormaPagtoField}` : "NULL"}
     WHERE ${faturaDataHoraExpr} BETWEEN ? AND ?
     ORDER BY ${faturaDataHoraExpr}, ${faturaDocumentoField ? `fv.${faturaDocumentoField}` : "fv.CODIGO"}`,
  );

  const caixaRows = await safeExecuteReportQuery(
    "CAIXA",
    `SELECT
       'CAIXA' AS ORIGEM,
       CASE
         WHEN COALESCE(${caixaCreditoField ? `cx.${caixaCreditoField}` : "0"}, 0) > 0 THEN 'CAIXA - CREDITOS'
         ELSE 'CAIXA - DEBITOS'
       END AS CATEGORIA,
       ${caixaDataHoraExpr} AS DATAHORA_EVENTO,
       TRIM(${caixaOperadorField ? `CAST(cx.${caixaOperadorField} AS VARCHAR(60))` : "''"}) AS OPERADOR_CAIXA,
       TRIM(${caixaOperadorField ? `CAST(cx.${caixaOperadorField} AS VARCHAR(60))` : "''"}) AS OPERADOR_LANCAMENTO,
       CAST(NULL AS VARCHAR(30)) AS TERMINAL,
       ${caixaCliForField ? `cx.${caixaCliForField}` : "CAST(NULL AS INTEGER)"} AS CLIENTE_CODIGO,
       COALESCE(TRIM(ccx.NOME), 'CONSUMIDOR') AS CLIENTE_NOME,
       CAST(${caixaDocumentoField ? `cx.${caixaDocumentoField}` : "cx.CODIGO"} AS VARCHAR(30)) AS DOCUMENTO,
       COALESCE(TRIM(fpcx.DESCRICAO), 'SEM FORMA') AS FORMA_PAGAMENTO,
       COALESCE(${caixaDebitoField ? `cx.${caixaDebitoField}` : "0"}, 0) AS DEBITO,
       COALESCE(${caixaCreditoField ? `cx.${caixaCreditoField}` : "0"}, 0) AS CREDITO,
       CAST(0 AS NUMERIC(18,2)) AS TROCO,
       ${caixaHistoricoExpr} AS HISTORICO
     FROM CAIXA cx
     LEFT JOIN CLIENTE ccx ON ccx.CODIGO = ${caixaCliForField ? `cx.${caixaCliForField}` : "NULL"}
     LEFT JOIN FORMAPAGTO fpcx ON fpcx.CODIGO = ${caixaFormaPagtoField ? `cx.${caixaFormaPagtoField}` : "NULL"}
     WHERE ${caixaDataHoraExpr} BETWEEN ? AND ?
       ${caixaModuloField ? `AND TRIM(COALESCE(CAST(cx.${caixaModuloField} AS VARCHAR(10)), '')) = 'FC'` : ""}
     ORDER BY ${caixaDataHoraExpr}, ${caixaDocumentoField ? `cx.${caixaDocumentoField}` : "cx.CODIGO"}`,
  );

  const contaRecebidaRows = await safeExecuteReportQuery(
    "CONTARECEBIDA",
    `SELECT
       'RECEBIMENTO' AS ORIGEM,
       'CONTAS RECEBIDAS' AS CATEGORIA,
       ${contaRecebidaDataHoraExpr} AS DATAHORA_EVENTO,
       TRIM(${contaRecebidaOperadorField ? `CAST(cr.${contaRecebidaOperadorField} AS VARCHAR(60))` : "''"}) AS OPERADOR_CAIXA,
       TRIM(${contaRecebidaOperadorField ? `CAST(cr.${contaRecebidaOperadorField} AS VARCHAR(60))` : "''"}) AS OPERADOR_LANCAMENTO,
       CAST(${contaRecebidaCaixaField ? `cr.${contaRecebidaCaixaField}` : "NULL"} AS VARCHAR(30)) AS TERMINAL,
       ${contaRecebidaClienteField ? `cr.${contaRecebidaClienteField}` : "CAST(NULL AS INTEGER)"} AS CLIENTE_CODIGO,
       COALESCE(TRIM(ccr.NOME), 'CONSUMIDOR') AS CLIENTE_NOME,
       CAST(${contaRecebidaDocumentoField ? `cr.${contaRecebidaDocumentoField}` : "cr.CODIGO"} AS VARCHAR(30)) AS DOCUMENTO,
       COALESCE(TRIM(fpcr.DESCRICAO), 'SEM FORMA') AS FORMA_PAGAMENTO,
       CAST(0 AS NUMERIC(18,2)) AS DEBITO,
       COALESCE(${contaRecebidaValorPagoField ? `cr.${contaRecebidaValorPagoField}` : "0"}, 0) AS CREDITO,
       CAST(0 AS NUMERIC(18,2)) AS TROCO,
       ${contaRecebidaHistoricoExpr} AS HISTORICO
     FROM CONTARECEBIDA cr
     LEFT JOIN CLIENTE ccr ON ccr.CODIGO = ${contaRecebidaClienteField ? `cr.${contaRecebidaClienteField}` : "NULL"}
     LEFT JOIN FORMAPAGTO fpcr ON fpcr.CODIGO = ${contaRecebidaFormaPagtoField ? `cr.${contaRecebidaFormaPagtoField}` : "NULL"}
     WHERE ${contaRecebidaDataHoraExpr} BETWEEN ? AND ?
     ORDER BY ${contaRecebidaDataHoraExpr}, ${contaRecebidaDocumentoField ? `cr.${contaRecebidaDocumentoField}` : "cr.CODIGO"}`,
  );

  const notaRows = await safeExecuteReportQuery(
    "CABENOTA",
    `SELECT
       'NOTA' AS ORIGEM,
       'NOTAS FISCAIS FC' AS CATEGORIA,
       ${notaDataHoraExpr} AS DATAHORA_EVENTO,
       TRIM(${notaOperadorField ? `CAST(n.${notaOperadorField} AS VARCHAR(60))` : "''"}) AS OPERADOR_CAIXA,
       TRIM(${notaOperadorField ? `CAST(n.${notaOperadorField} AS VARCHAR(60))` : "''"}) AS OPERADOR_LANCAMENTO,
       CAST(${notaTerminalField ? `n.${notaTerminalField}` : "NULL"} AS VARCHAR(30)) AS TERMINAL,
       ${notaClienteField ? `n.${notaClienteField}` : "CAST(NULL AS INTEGER)"} AS CLIENTE_CODIGO,
       COALESCE(TRIM(cn.NOME), 'CONSUMIDOR') AS CLIENTE_NOME,
       CAST(${notaNumeroField ? `n.${notaNumeroField}` : "n.CODIGO"} AS VARCHAR(30)) AS DOCUMENTO,
       COALESCE(TRIM(fpn.DESCRICAO), 'SEM FORMA') AS FORMA_PAGAMENTO,
       CAST(0 AS NUMERIC(18,2)) AS DEBITO,
       COALESCE(${notaTotalField ? `n.${notaTotalField}` : "0"}, 0) AS CREDITO,
       COALESCE(${notaTrocoField ? `n.${notaTrocoField}` : "0"}, 0) AS TROCO,
       ${notaHistoricoExpr} AS HISTORICO
     FROM CABENOTA n
     LEFT JOIN CLIENTE cn ON cn.CODIGO = ${notaClienteField ? `n.${notaClienteField}` : "NULL"}
     LEFT JOIN FORMAPAGTO fpn ON fpn.CODIGO = ${notaFormaPagtoField ? `n.${notaFormaPagtoField}` : "NULL"}
     WHERE ${notaDataHoraExpr} BETWEEN ? AND ?
       ${notaModeloField ? `AND n.${notaModeloField} IN (65, 55, 1)` : ""}
     ORDER BY ${notaDataHoraExpr}, ${notaNumeroField ? `n.${notaNumeroField}` : "n.CODIGO"}`,
  );

  const rows = [
    ...retiradaRows,
    ...suprimentoRows,
    ...faturaRows,
    ...caixaRows,
    ...contaRecebidaRows,
    ...notaRows,
  ]
    .map((row) => ({
      ...row,
      OPERADOR_CAIXA: normalizeOperatorName(row.OPERADOR_CAIXA),
      OPERADOR_LANCAMENTO: normalizeOperatorName(row.OPERADOR_LANCAMENTO),
    }))
    .filter((row) => !operadorSelecionadoNome || String(row.OPERADOR_CAIXA ?? "").trim().toUpperCase() === operadorSelecionadoNome.toUpperCase())
    .sort((a, b) => {
    const operadorA = String(a.OPERADOR_CAIXA ?? "").trim();
    const operadorB = String(b.OPERADOR_CAIXA ?? "").trim();
    const categoriaA = String(a.CATEGORIA ?? "").trim();
    const categoriaB = String(b.CATEGORIA ?? "").trim();
    const formaA = String(a.FORMA_PAGAMENTO ?? "").trim();
    const formaB = String(b.FORMA_PAGAMENTO ?? "").trim();
    const dataA = new Date(a.DATAHORA_EVENTO ?? 0).getTime();
    const dataB = new Date(b.DATAHORA_EVENTO ?? 0).getTime();
    const docA = String(a.DOCUMENTO ?? "");
    const docB = String(b.DOCUMENTO ?? "");

      return operadorA.localeCompare(operadorB)
        || categoriaA.localeCompare(categoriaB)
        || formaA.localeCompare(formaB)
        || dataA - dataB
        || docA.localeCompare(docB);
    });

  const operatorsMap = rows.reduce((acc, row) => {
    const operatorName = String(row.OPERADOR_CAIXA ?? "SEM OPERADOR").trim() || "SEM OPERADOR";
    const category = String(row.CATEGORIA ?? "OUTROS").trim();
    const paymentMethod = String(row.FORMA_PAGAMENTO ?? "SEM FORMA").trim() || "SEM FORMA";
    const debit = toNumber(row.DEBITO);
    const credit = toNumber(row.CREDITO);
    const troco = toNumber(row.TROCO);
    const line = {
      origem: String(row.ORIGEM ?? ""),
      categoria: category,
      dataHora: toIsoDate(row.DATAHORA_EVENTO),
      operadorCaixa: operatorName,
      operadorLancamento: String(row.OPERADOR_LANCAMENTO ?? "").trim(),
      terminal: String(row.TERMINAL ?? "").trim(),
      clienteCodigo: row.CLIENTE_CODIGO,
      clienteNome: String(row.CLIENTE_NOME ?? ""),
      documento: String(row.DOCUMENTO ?? ""),
      formaPagamento: paymentMethod,
      debito: debit,
      credito: credit,
      troco,
      historico: String(row.HISTORICO ?? ""),
      saldo: credit - debit - troco,
    };

    const current = acc[operatorName] ?? {
      operador: operatorName,
      groupsMap: {},
      totals: {
        debito: 0,
        credito: 0,
        troco: 0,
        saldo: 0,
        lancamentos: 0,
      },
    };

    const groupKey = `${category}::${paymentMethod}`;
    const currentGroup = current.groupsMap[groupKey] ?? {
      categoria: category,
      formaPagamento: paymentMethod,
      items: [],
      subtotal: {
        debito: 0,
        credito: 0,
        troco: 0,
        saldo: 0,
        lancamentos: 0,
      },
    };

    currentGroup.items.push(line);
    currentGroup.subtotal.debito += debit;
    currentGroup.subtotal.credito += credit;
    currentGroup.subtotal.troco += troco;
    currentGroup.subtotal.saldo += line.saldo;
    currentGroup.subtotal.lancamentos += 1;
    current.groupsMap[groupKey] = currentGroup;

    current.totals.debito += debit;
    current.totals.credito += credit;
    current.totals.troco += troco;
    current.totals.saldo += line.saldo;
    current.totals.lancamentos += 1;
    acc[operatorName] = current;
    return acc;
  }, {});

  const operadores = Object.values(operatorsMap)
    .map((group) => ({
      operador: group.operador,
      grupos: Object.values(group.groupsMap).sort((a, b) => {
        const categoryDiff = a.categoria.localeCompare(b.categoria);
        return categoryDiff !== 0 ? categoryDiff : a.formaPagamento.localeCompare(b.formaPagamento);
      }),
      totals: group.totals,
    }))
    .sort((a, b) => a.operador.localeCompare(b.operador));

  const totals = operadores.reduce(
    (acc, operadorGroup) => ({
      debito: acc.debito + operadorGroup.totals.debito,
      credito: acc.credito + operadorGroup.totals.credito,
      troco: acc.troco + operadorGroup.totals.troco,
      saldo: acc.saldo + operadorGroup.totals.saldo,
      lancamentos: acc.lancamentos + operadorGroup.totals.lancamentos,
      operadores: acc.operadores + 1,
    }),
    { debito: 0, credito: 0, troco: 0, saldo: 0, lancamentos: 0, operadores: 0 }
  );

  return {
    filters: { startDate, endDate, operador: operador || null },
    operadores,
    totals,
  };
}

app.get("/health", (_req, res) => {
  res.json({ ok: true, library: firebirdLibraryPath });
});

app.get("/metadata", async (req, res) => {
  try {
    const dbConfig = buildDbConfig(req.query);
    const clientDocumentField = await detectClientDocumentField(dbConfig);
    const supplier = await initializeSupplierLookup(dbConfig);

    res.json({
      database: getDatabaseName(dbConfig),
      structure: {
        CABENOTA: ["NOTAFISCAL", "DATAEMISSAO", "CLIENTE", "TOTALTABELA"],
        CONTARECEBER: ["CLIENTE", "VENCIMENTO", "VALORATU", "SALDO", "VALORAMOR"],
        CONTAPAGAR: ["FORNECEDOR", "VENCIMENTO", "VALORATU", "VALORAMOR"],
        CAIXA: ["DATA", "CREDITO", "DEBITO"],
        MOVIBANCO: ["DATA", "CONTA", "BANCO", "OPERA", "VALOR"],
        CLIENTE: ["CODIGO", "NOME", clientDocumentField || "CPF/CNPJ_INDISPONIVEL", "CIDADE", "FONE"],
        CABEORCA: ["CODIGO", "ORCA", "CLIENTE", "DATA", "TOTAL", "VALORORCA"],
        CABEOS: ["CODIGO", "OS", "CLIENTE", "DATAENTRADA", "DATASAIDA", "TOTALOS", "RECLAMACAO1", "OBSERVACAO1", "STATUS"],
      },
      supplierLookup: supplier.tableName
        ? { table: supplier.tableName, nameField: supplier.nameField }
        : null,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/resumo-financeiro", async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const payload = await buildFinancialSummary(
      String(startDate),
      String(endDate),
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/vendas", async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const rows = await executeRows(
      `SELECT
         n.NOTAFISCAL AS NUMERO,
         n.DATAEMISSAO AS DATA,
         c.NOME AS CLIENTE,
         n.TOTALTABELA AS TOTAL
       FROM CABENOTA n
       LEFT JOIN CLIENTE c ON n.CLIENTE = c.CODIGO
       WHERE n.DATAEMISSAO BETWEEN ? AND ?
       ORDER BY n.DATAEMISSAO DESC`,
      [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T00:00:00`)],
      buildDbConfig(req.query)
    );
    const total = rows.reduce((sum, row) => sum + toNumber(row.TOTAL), 0);
    return res.json({ rows, totals: { total, count: rows.length } });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/vendas-detalhado", async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const payload = await buildSalesDetailedByClient(
      String(startDate),
      String(endDate),
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/vendas-formapagto", async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const payload = await buildSalesByPaymentMethod(
      String(startDate),
      String(endDate),
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/vendas-totais-formapagto", async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const payload = await buildSalesTotalsByPaymentMethod(
      String(startDate),
      String(endDate),
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/vendas-cliente-formapagto", async (req, res) => {
  const { startDate, endDate, formaPagto } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const payload = await buildSalesByClientAndPaymentMethod(
      String(startDate),
      String(endDate),
      formaPagto ? String(formaPagto) : "",
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/produtos-mais-vendidos", async (req, res) => {
  const { dataInicio, dataFim } = req.query;
  if (!dataInicio || !dataFim) {
    return res.status(400).json({ error: "Informe dataInicio e dataFim." });
  }

  try {
    const payload = await buildProductSalesRanking(
      String(dataInicio),
      String(dataFim),
      buildDbConfig(req.query),
      "DESC"
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/produtos-menos-vendidos", async (req, res) => {
  const { dataInicio, dataFim } = req.query;
  if (!dataInicio || !dataFim) {
    return res.status(400).json({ error: "Informe dataInicio e dataFim." });
  }

  try {
    const payload = await buildProductSalesRanking(
      String(dataInicio),
      String(dataFim),
      buildDbConfig(req.query),
      "ASC"
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/produtos-movimentacao", async (req, res) => {
  const { dataInicio, dataFim } = req.query;
  if (!dataInicio || !dataFim) {
    return res.status(400).json({ error: "Informe dataInicio e dataFim." });
  }

  try {
    const payload = await buildProductMovementReport(
      String(dataInicio),
      String(dataFim),
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/fechamento-caixa-operador", async (req, res) => {
  const { startDate, endDate, operador } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const dbConfig = buildDbConfig(req.query);
    const data = await buildCashClosingByOperator(
      String(startDate),
      String(endDate),
      operador ? String(operador) : "",
      dbConfig
    );
    return res.json(data);
  } catch (error) {
    console.error("Erro fechamento-caixa-operador:", error);
    return res.status(500).json({ error: error.message || "Erro ao gerar relatório de fechamento de caixa." });
  }
});

app.get("/usuarios-caixa", async (req, res) => {
  try {
    const dbConfig = buildDbConfig(req.query);
    const relationName = await detectFirstExistingRelation(["USUARIOS", "USUARIO"], dbConfig);
    if (!relationName) {
      return res.status(404).json({ error: "Tabela de usuários não encontrada no banco Firebird." });
    }

    const fields = await getRelationFields(relationName, dbConfig);
    const codigoField = pickExistingField(fields, ["CODIGO", "ID", "CODUSUARIO"]);
    const nomeField = pickExistingField(fields, ["NOME", "USUARIO", "LOGIN", "NOMECOMPLETO", "NOMEUSUARIO", "DESCRICAO"]);
    const ativoField = pickExistingField(fields, ["ATIVO", "STATUS", "SITUACAO"]);

    if (!codigoField || !nomeField) {
      return res.status(500).json({ error: `Estrutura inválida da tabela ${relationName} para listar usuários.` });
    }

    const rows = await executeRows(
      `SELECT
         TRIM(CAST(${codigoField} AS VARCHAR(20))) AS CODIGO,
         TRIM(CAST(${nomeField} AS VARCHAR(120))) AS NOME
       FROM ${relationName}
       ${ativoField ? `WHERE COALESCE(TRIM(CAST(${ativoField} AS VARCHAR(10))), 'S') IN ('S', 'A', '1', 'ATIVO')` : ""}
       ORDER BY ${nomeField}`,
      [],
      dbConfig
    );

    return res.json({
      usuarios: rows
        .map((row) => ({
          codigo: String(row.CODIGO ?? "").trim(),
          nome: String(row.NOME ?? "").trim(),
        }))
        .filter((row) => row.codigo && row.nome),
    });
  } catch (error) {
    console.error("Erro usuarios-caixa:", error);
    return res.status(500).json({ error: error.message || "Erro ao consultar usuários de caixa." });
  }
});

app.get("/produtos-sem-preco-venda", async (req, res) => {
  try {
    const rows = await executeRows(
      `SELECT
         CODIGO,
         DESCRICAO,
         PRECOVENDA,
         PRECOMPRA
       FROM PRODUTO
       WHERE STATUS = 'A'
         AND (PRECOVENDA IS NULL OR PRECOVENDA = 0)
       ORDER BY DESCRICAO`,
      [],
      buildDbConfig(req.query)
    );
    return res.json({ rows });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/produtos-sem-preco-custo", async (req, res) => {
  try {
    const rows = await executeRows(
      `SELECT
         CODIGO,
         DESCRICAO,
         PRECOVENDA,
         PRECOMPRA
       FROM PRODUTO
       WHERE STATUS = 'A'
         AND (PRECOMPRA IS NULL OR PRECOMPRA = 0)
       ORDER BY DESCRICAO`,
      [],
      buildDbConfig(req.query)
    );
    return res.json({ rows });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/produtos-ibs-cbs", async (req, res) => {
  try {
    const dbConfig = buildDbConfig(req.query);

    const produtoFields = await getRelationFields("PRODUTO", dbConfig);
    const fieldExists = (name) => produtoFields.includes(name);

    const codbarraField = fieldExists("CODBARRA") ? "CODBARRA" : "CAST(NULL AS VARCHAR(50)) AS CODBARRA";
    const ncmField = fieldExists("NCM") ? "NCM" : "CAST(NULL AS VARCHAR(20)) AS NCM";
    const cestField = fieldExists("CEST") ? "CEST" : "CAST(NULL AS VARCHAR(20)) AS CEST";
    const tipoicmsField = fieldExists("TIPOICMS") ? "TIPOICMS" : "CAST(NULL AS VARCHAR(20)) AS TIPOICMS";
    const entCstField = fieldExists("ENT_CST") ? "ENT_CST" : "CAST(NULL AS VARCHAR(20)) AS ENT_CST";
    const ibscbsCstField = fieldExists("IBSCBS_CST") ? "IBSCBS_CST" : "CAST(NULL AS VARCHAR(20)) AS IBSCBS_CST";
    const ibscbsCclasstribField = fieldExists("IBSCBS_CCLASSTRIB") ? "IBSCBS_CCLASSTRIB" : "CAST(NULL AS VARCHAR(20)) AS IBSCBS_CCLASSTRIB";
    const ibsPibsufField = fieldExists("IBS_PIBSUF") ? "IBS_PIBSUF" : "CAST(NULL AS VARCHAR(20)) AS IBS_PIBSUF";
    const ibsPredaliqField = fieldExists("IBS_PREDALIQ") ? "IBS_PREDALIQ" : "CAST(NULL AS NUMERIC(18,4)) AS IBS_PREDALIQ";
    const cbsPcbsField = fieldExists("CBS_PCBS") ? "CBS_PCBS" : "CAST(NULL AS VARCHAR(20)) AS CBS_PCBS";
    const ibsPaliqefetField = fieldExists("IBS_PALIQEFET") ? "IBS_PALIQEFET" : "CAST(NULL AS NUMERIC(18,4)) AS IBS_PALIQEFET";
    const cbsPaliqefetField = fieldExists("CBS_PALIQEFET") ? "CBS_PALIQEFET" : "CAST(NULL AS NUMERIC(18,4)) AS CBS_PALIQEFET";
    const cbsPredaliqField = fieldExists("CBS_PREDALIQ") ? "CBS_PREDALIQ" : "CAST(NULL AS NUMERIC(18,4)) AS CBS_PREDALIQ";

    const filtros = [];
    const params = [];

    const ncm = String(req.query.ncm || "").trim();
    const cest = String(req.query.cest || "").trim();
    const semValor = String(req.query.semValor || "").trim().toLowerCase();

    if (ncm && fieldExists("NCM")) {
      filtros.push("CAST(NCM AS VARCHAR(30)) CONTAINING ?");
      params.push(ncm);
    }

    if (cest && fieldExists("CEST")) {
      filtros.push("CAST(CEST AS VARCHAR(30)) CONTAINING ?");
      params.push(cest);
    }

    if (semValor === "ibs") {
      const semIbsCondition = [
        fieldExists("IBS_PREDALIQ")
          ? "COALESCE(TRIM(CAST(IBS_PREDALIQ AS VARCHAR(40))), '') IN ('', '0', '0,0', '0,00', '0.00', '0.0000')"
          : null,
        fieldExists("IBS_PALIQEFET")
          ? "COALESCE(TRIM(CAST(IBS_PALIQEFET AS VARCHAR(40))), '') IN ('', '0', '0,0', '0,00', '0.00', '0.0000')"
          : null,
      ].filter(Boolean).join(" AND ");
      if (semIbsCondition) filtros.push(`(${semIbsCondition})`);
    } else if (semValor === "cbs") {
      const semCbsCondition = [
        fieldExists("CBS_PREDALIQ")
          ? "COALESCE(TRIM(CAST(CBS_PREDALIQ AS VARCHAR(40))), '') IN ('', '0', '0,0', '0,00', '0.00', '0.0000')"
          : null,
        fieldExists("CBS_PALIQEFET")
          ? "COALESCE(TRIM(CAST(CBS_PALIQEFET AS VARCHAR(40))), '') IN ('', '0', '0,0', '0,00', '0.00', '0.0000')"
          : null,
      ].filter(Boolean).join(" AND ");
      if (semCbsCondition) filtros.push(`(${semCbsCondition})`);
    } else if (semValor === "todos") {
      const semTodosCondition = [
        fieldExists("IBS_PREDALIQ")
          ? "COALESCE(TRIM(CAST(IBS_PREDALIQ AS VARCHAR(40))), '') IN ('', '0', '0,0', '0,00', '0.00', '0.0000')"
          : null,
        fieldExists("IBS_PALIQEFET")
          ? "COALESCE(TRIM(CAST(IBS_PALIQEFET AS VARCHAR(40))), '') IN ('', '0', '0,0', '0,00', '0.00', '0.0000')"
          : null,
        fieldExists("CBS_PREDALIQ")
          ? "COALESCE(TRIM(CAST(CBS_PREDALIQ AS VARCHAR(40))), '') IN ('', '0', '0,0', '0,00', '0.00', '0.0000')"
          : null,
        fieldExists("CBS_PALIQEFET")
          ? "COALESCE(TRIM(CAST(CBS_PALIQEFET AS VARCHAR(40))), '') IN ('', '0', '0,0', '0,00', '0.00', '0.0000')"
          : null,
      ].filter(Boolean).join(" AND ");
      if (semTodosCondition) filtros.push(`(${semTodosCondition})`);
    }

    // Apenas produtos ativos (detecta nome do campo de status)
    const statusField = pickExistingField(produtoFields, ["STATUS", "SITUACAO", "ATIVO", "ST"]);
    if (statusField) {
      filtros.push(
        `COALESCE(TRIM(CAST(${statusField} AS VARCHAR(12))), '') IN ('A', 'ATIVO', 'S', 'SIM', '1', 'T', 'TRUE', 'Y', 'YES')`
      );
    }

    const whereClause = filtros.length > 0 ? `WHERE ${filtros.join(" AND ")}` : "";

    const limitRaw = Number.parseInt(String(req.query.limit ?? "1000"), 10);
    const safeLimit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 5000) : 1000;

    const rows = await executeRows(
      `SELECT
         FIRST ${safeLimit}
         CODIGO,
         ${codbarraField},
         DESCRICAO,
         ${ncmField},
         ${cestField},
         ${tipoicmsField},
         ${entCstField},
         ${ibscbsCstField},
         ${ibscbsCclasstribField},
         ${ibsPibsufField},
         ${ibsPredaliqField},
         ${cbsPcbsField},
         ${ibsPaliqefetField},
         ${cbsPaliqefetField},
         ${cbsPredaliqField}
       FROM PRODUTO
       ${whereClause}
       ORDER BY DESCRICAO`,
      params,
      dbConfig
    );

    return res.json({
      rows,
      meta: {
        limitApplied: safeLimit,
        truncated: rows.length >= safeLimit,
        fields: produtoFields.filter((f) =>
          [
            "CODBARRA",
            "NCM",
            "CEST",
            "TIPOICMS",
            "ENT_CST",
            "IBSCBS_CST",
            "IBSCBS_CCLASSTRIB",
            "IBS_PIBSUF",
            "IBS_PREDALIQ",
            "CBS_PCBS",
            "IBS_PALIQEFET",
            "CBS_PALIQEFET",
            "CBS_PREDALIQ",
          ].includes(f)
        ),
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.post("/produtos-ibs-cbs/atualizar", async (req, res) => {
  try {
    const dbConfig = buildDbConfig(req.query);
    const planilhaRows = Array.isArray(req.body?.rows) ? req.body.rows : null;
    if (!planilhaRows || planilhaRows.length === 0) {
      return res.status(400).json({ error: "Nenhum dado da planilha foi informado." });
    }

    const produtoFields = await getRelationFields("PRODUTO", dbConfig);
    const fieldSet = new Set(produtoFields);
    const updatableFields = [
      "IBSCBS_CST",
      "IBSCBS_CCLASSTRIB",
      "IBS_PIBSUF",
      "IBS_PREDALIQ",
      "CBS_PCBS",
      "IBS_PALIQEFET",
      "CBS_PALIQEFET",
      "CBS_PREDALIQ",
    ].filter((field) => fieldSet.has(field));

    if (updatableFields.length === 0) {
      return res.status(400).json({ error: "Tabela PRODUTO sem campos IBS/CBS compatíveis para atualização." });
    }

    const ncmField = pickExistingField(produtoFields, ["NCM"]);
    const cestField = pickExistingField(produtoFields, ["CEST"]);
    if (!ncmField || !cestField) {
      return res.status(400).json({ error: "Campos NCM/CEST não encontrados na tabela PRODUTO." });
    }

    const ncmMap = new Map();
    const skippedRows = [];

    for (let index = 0; index < planilhaRows.length; index += 1) {
      const input = planilhaRows[index] || {};
      const ncm = normalizeTaxCode(input.NCM);
      const cest = normalizeTaxCode(input.CEST);
      const payload = {};

      for (const field of updatableFields) {
        const rawValue = input[field];
        if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
          continue;
        }

        if (field === "IBS_PREDALIQ" || field === "IBS_PALIQEFET" || field === "CBS_PALIQEFET" || field === "CBS_PREDALIQ") {
          payload[field] = parseNullableNumber(rawValue);
        } else {
          payload[field] = normalizeLookupValue(rawValue);
        }
      }

      if (Object.keys(payload).length === 0) {
        skippedRows.push({ index: index + 2, reason: "linha sem campos IBS/CBS válidos" });
        continue;
      }

      if (!ncm || !cest) {
        skippedRows.push({ index: index + 2, reason: "NCM/CEST ausentes ou inválidos" });
        continue;
      }

      const key = `${ncm}|${cest}`;
      ncmMap.set(key, { ncm, cest, payload, sourceRow: index + 2 });
    }

    if (ncmMap.size === 0) {
      return res.status(400).json({
        error: "Planilha sem combinações válidas de NCM e CEST.",
        skippedRows,
      });
    }

    const produtos = await executeRows(
      `SELECT CODIGO, ${ncmField} AS NCM, ${cestField} AS CEST
       FROM PRODUTO`,
      [],
      dbConfig
    );

    let matched = 0;
    let updated = 0;
    const existingKeys = new Set(
      produtos.map((produto) => `${normalizeTaxCode(produto.NCM)}|${normalizeTaxCode(produto.CEST)}`)
    );
    const notMatched = [];

    for (const produto of produtos) {
      const ncm = normalizeTaxCode(produto.NCM);
      const cest = normalizeTaxCode(produto.CEST);
      const key = `${ncm}|${cest}`;
      const found = ncmMap.get(key);
      if (!found) {
        continue;
      }

      matched += 1;
      const entries = Object.entries(found.payload);
      if (!entries.length) continue;

      const setters = entries.map(([field]) => `${field} = ?`);
      const values = entries.map(([, value]) => value);
      values.push(produto.CODIGO);

      await executeNonQuery(
        `UPDATE PRODUTO SET ${setters.join(", ")} WHERE CODIGO = ?`,
        values,
        dbConfig
      );
      updated += 1;
    }

    for (const [, value] of ncmMap) {
      if (!existingKeys.has(`${value.ncm}|${value.cest}`)) {
        notMatched.push({
          ncm: value.ncm,
          cest: value.cest,
          sourceRow: value.sourceRow,
        });
      }
    }

    return res.json({
      success: true,
      summary: {
        receivedRows: planilhaRows.length,
        validRows: ncmMap.size,
        skippedRowsCount: skippedRows.length,
        matchedProducts: matched,
        updatedProducts: updated,
        notMatchedCount: notMatched.length,
      },
      skippedRows,
      notMatched,
      updatableFields,
    });
  } catch (error) {
    console.error("Erro produtos-ibs-cbs/atualizar:", error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/produtos-sem-ncm", async (req, res) => {
  try {
    const dbConfig = buildDbConfig(req.query);
    const fieldRows = await executeRows(
      `SELECT TRIM(rf.RDB$FIELD_NAME) AS FIELD_NAME
       FROM RDB$RELATION_FIELDS rf
       WHERE TRIM(rf.RDB$RELATION_NAME) = 'PRODUTO'
         AND TRIM(rf.RDB$FIELD_NAME) IN ('CODBARRA', 'NCM', 'CEST')
       ORDER BY rf.RDB$FIELD_POSITION`,
      [],
      dbConfig
    );

    const availableFields = new Set(fieldRows.map((row) => String(row.FIELD_NAME ?? "").trim().toUpperCase()));
    const codBarraField = availableFields.has("CODBARRA") ? "CODBARRA" : "CAST(NULL AS VARCHAR(50)) AS CODBARRA";
    const ncmField = availableFields.has("NCM") ? "NCM" : "CAST(NULL AS VARCHAR(20)) AS NCM";
    const cestField = availableFields.has("CEST") ? "CEST" : "CAST(NULL AS VARCHAR(20)) AS CEST";

    const rows = await executeRows(
      `SELECT
         CODIGO,
         ${codBarraField},
         DESCRICAO,
         ${ncmField},
         ${cestField}
       FROM PRODUTO
       WHERE STATUS = 'A'
         AND ${availableFields.has("NCM") ? "(NCM IS NULL OR TRIM(NCM) = '')" : "1 = 1"}
       ORDER BY DESCRICAO`,
      [],
      dbConfig
    );

    return res.json({
      rows,
      meta: {
        fields: {
          codbarra: availableFields.has("CODBARRA"),
          ncm: availableFields.has("NCM"),
          cest: availableFields.has("CEST"),
        },
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/formas-pagamento", async (req, res) => {
  try {
    const rows = await executeRows(
      `SELECT CODIGO, DESCRICAO
       FROM FORMAPAGTO
       ORDER BY DESCRICAO`,
      [],
      buildDbConfig(req.query)
    );
    return res.json({
      rows: rows.map((row) => ({
        codigo: row.CODIGO,
        descricao: row.DESCRICAO,
      })),
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/contas-receber", async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const rows = await executeRows(
      `SELECT
         cr.VENCIMENTO,
         c.NOME AS CLIENTE,
         cr.VALORATU,
         cr.SALDO
       FROM CONTARECEBER cr
       LEFT JOIN CLIENTE c ON cr.CLIENTE = c.CODIGO
       WHERE cr.VENCIMENTO BETWEEN ? AND ?
       ORDER BY cr.VENCIMENTO`,
      [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T00:00:00`)],
      buildDbConfig(req.query)
    );
    const total = rows.reduce((sum, row) => sum + toNumber(row.VALORATU), 0);
    const aberto = rows.reduce((sum, row) => sum + toNumber(row.SALDO), 0);
    return res.json({ rows, totals: { total, aberto, recebido: total - aberto, count: rows.length } });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/contas-pagar", async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const dbConfig = buildDbConfig(req.query);
    const supplier = await initializeSupplierLookup(dbConfig);
    const supplierSelect = supplier.tableName
      ? `f.${supplier.nameField} AS FORNECEDOR`
      : `CAST(cp.FORNECEDOR AS VARCHAR(50)) AS FORNECEDOR`;
    const supplierJoin = supplier.tableName
      ? `LEFT JOIN ${supplier.tableName} f ON cp.FORNECEDOR = f.CODIGO`
      : "";

    const rows = await executeRows(
      `SELECT
         cp.VENCIMENTO,
         ${supplierSelect},
         cp.VALORATU,
         cp.VALORAMOR,
         (cp.VALORATU - cp.VALORAMOR) AS ABERTO
       FROM CONTAPAGAR cp
       ${supplierJoin}
       WHERE cp.VENCIMENTO BETWEEN ? AND ?
       ORDER BY cp.VENCIMENTO`,
      [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T00:00:00`)],
      dbConfig
    );
    const total = rows.reduce((sum, row) => sum + toNumber(row.VALORATU), 0);
    const pago = rows.reduce((sum, row) => sum + toNumber(row.VALORAMOR), 0);
    return res.json({ rows, totals: { total, pago, aberto: total - pago, count: rows.length } });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/clientes", async (req, res) => {
  try {
    const dbConfig = buildDbConfig(req.query);
    const clientDocumentField = await detectClientDocumentField(dbConfig);
    const search = String(req.query.search || "").trim();
    const documentSelect = clientDocumentField
      ? `${clientDocumentField} AS CNPJ_CPF`
      : `CAST(NULL AS VARCHAR(30)) AS CNPJ_CPF`;
    const documentFilter = clientDocumentField ? `${clientDocumentField} LIKE ? OR ` : "";

    let sql = `SELECT FIRST 100 c.CODIGO, c.NOME, ${documentSelect}, ci.NOME AS CIDADE, c.FONE, c.CELULAR
               FROM CLIENTE c
               LEFT JOIN CIDADES ci ON c.CIDADE = ci.CODIGO`;
    let params = [];

    if (search) {
      const term = `%${search}%`;
      const cityFilter = "UPPER(COALESCE(ci.NOME, '')) LIKE UPPER(?) OR ";
      sql += ` WHERE UPPER(c.NOME) LIKE UPPER(?) OR ${documentFilter}${cityFilter}CAST(c.CODIGO AS VARCHAR(20)) LIKE ?`;
      params = clientDocumentField ? [term, term, term, term] : [term, term, term];
    }

    sql += " ORDER BY c.NOME";

    const rows = await executeRows(sql, params, dbConfig);
    return res.json({ rows, documentField: clientDocumentField });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/contas-receber-cliente", async (req, res) => {
  const { startDate, endDate, cliente } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const payload = await buildAccountsReceivableByClient(
      String(startDate),
      String(endDate),
      cliente ? String(cliente) : "",
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/contas-pagar-fornecedor", async (req, res) => {
  const { startDate, endDate, fornecedor } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const payload = await buildAccountsPayableBySupplier(
      String(startDate),
      String(endDate),
      fornecedor ? String(fornecedor) : "",
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/contas-recebidas", async (req, res) => {
  const { startDate, endDate, cliente, dateField } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  const selectedDateField = String(dateField || "DATAPAGTO").toUpperCase() === "DATABAIXA"
    ? "cr.DATABAIXA"
    : "cr.DATAPAGTO";

  try {
    const payload = await buildReceivedAccounts(
      String(startDate),
      String(endDate),
      cliente ? String(cliente) : "",
      selectedDateField,
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/contas-pagas", async (req, res) => {
  const { startDate, endDate, fornecedor } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const payload = await buildPaidAccounts(
      String(startDate),
      String(endDate),
      fornecedor ? String(fornecedor) : "",
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/test-fornecedor-columns", async (req, res) => {
  try {
    const supplierInfo = await getSupplierLookup(buildDbConfig(req.query));
    return res.json(supplierInfo);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/orcamentos", async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const rows = await executeRows(
      `SELECT
         o.ORCA AS NUMERO,
         o.DATA,
         c.NOME AS CLIENTE,
         COALESCE(o.VALORORCA, o.TOTAL) AS TOTAL
       FROM CABEORCA o
       LEFT JOIN CLIENTE c ON o.CLIENTE = c.CODIGO
       WHERE o.DATA BETWEEN ? AND ?
       ORDER BY o.DATA DESC`,
      [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T00:00:00`)],
      buildDbConfig(req.query)
    );
    const total = rows.reduce((sum, row) => sum + toNumber(row.TOTAL), 0);
    return res.json({ rows, totals: { total, count: rows.length } });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/os", async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const rows = await executeRows(
      `SELECT
         os.OS AS NUMERO,
         os.DATAENTRADA AS DATA,
         os.DATASAIDA,
         c.NOME AS CLIENTE,
         os.RECLAMACAO1,
         os.OBSERVACAO1,
         os.STATUS,
         os.TOTALOS AS TOTAL
       FROM CABEOS os
       LEFT JOIN CLIENTE c ON os.CLIENTE = c.CODIGO
       WHERE os.DATAENTRADA BETWEEN ? AND ?
       ORDER BY os.DATAENTRADA DESC`,
      [new Date(`${startDate}T00:00:00`), new Date(`${endDate}T00:00:00`)],
      buildDbConfig(req.query)
    );
    return res.json({
      rows,
      totals: {
        total: rows.reduce((sum, row) => sum + toNumber(row.TOTAL), 0),
        count: rows.length,
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/os-periodo", async (req, res) => {
  const { startDate, endDate, status } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const payload = await buildOsByPeriod(
      String(startDate),
      String(endDate),
      status ? String(status) : "todas",
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get("/os-ranking", async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "Informe startDate e endDate." });
  }

  try {
    const payload = await buildOsRanking(
      String(startDate),
      String(endDate),
      buildDbConfig(req.query)
    );
    return res.json(payload);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
});

initializeSupplierLookup(null).catch(() => null);

app.listen(port, () => console.log(`Firebird service listening on ${port}`));