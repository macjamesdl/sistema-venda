import { Client, Product, ImportPreviewItem, ImportResult } from '../types';
import { cleanDigits } from './formatters';

/**
 * Utilitário para parsear CSV e JSON e validar importação de clientes e produtos
 */

export function parseCsvText(csvText: string): Record<string, string>[] {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  // Determine delimiter: semicolon or comma
  const headerLine = lines[0];
  const delimiter = headerLine.includes(';') ? ';' : ',';

  const headers = headerLine.split(delimiter).map((h) => h.replace(/^["']|["']$/g, '').trim());

  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine.trim()) continue;

    const values: string[] = [];
    let insideQuotes = false;
    let currentVal = '';

    for (let c = 0; c < rawLine.length; c++) {
      const char = rawLine[c];
      if (char === '"') {
        insideQuotes = !insideQuotes;
      } else if (char === delimiter && !insideQuotes) {
        values.push(currentVal.trim().replace(/^"|"$/g, ''));
        currentVal = '';
      } else {
        currentVal += char;
      }
    }
    values.push(currentVal.trim().replace(/^"|"$/g, ''));

    const rowObj: Record<string, string> = {};
    headers.forEach((hdr, idx) => {
      rowObj[hdr] = values[idx] || '';
    });
    rows.push(rowObj);
  }

  return rows;
}

export function validateClientsToImport(
  rawRows: Record<string, string>[],
  existingClients: Client[],
  userId: string
): { items: ImportPreviewItem<Omit<Client, 'id' | 'createdAt' | 'updatedAt'>>[]; result: ImportResult } {
  const items: ImportPreviewItem<Omit<Client, 'id' | 'createdAt' | 'updatedAt'>>[] = [];
  const existingPhones = new Set(existingClients.map((c) => cleanDigits(c.phone || c.whatsapp)));
  const filePhones = new Set<string>();

  let validCount = 0;
  let errorCount = 0;
  let duplicateCount = 0;

  for (const row of rawRows) {
    const name = row['Nome'] || row['nome'] || row['RazaoSocial'] || row['razao_social'] || row['Cliente'] || '';
    const phone = row['Telefone'] || row['telefone'] || row['WhatsApp'] || row['whatsapp'] || row['Celular'] || '';
    const tradeName = row['Fantasia'] || row['NomeFantasia'] || row['tradeName'] || '';
    const cpf = row['CPF'] || row['CNPJ'] || row['cpf'] || row['cnpj'] || row['Documento'] || '';
    const email = row['Email'] || row['email'] || '';
    const city = row['Cidade'] || row['cidade'] || '';
    const state = (row['Estado'] || row['UF'] || row['uf'] || 'SP').toUpperCase();
    const street = row['Rua'] || row['Logradouro'] || row['Endereco'] || '';
    const number = row['Numero'] || row['numero'] || 'S/N';
    const neighborhood = row['Bairro'] || row['bairro'] || '';
    const cep = row['CEP'] || row['cep'] || '';
    const notes = row['Observacoes'] || row['notas'] || '';

    const errors: string[] = [];
    if (!name.trim()) errors.push('Nome / Razão Social é obrigatório');
    if (!phone.trim()) errors.push('Telefone / WhatsApp é obrigatório');

    const cleanPhone = cleanDigits(phone);
    let isDuplicate = false;

    if (cleanPhone) {
      if (existingPhones.has(cleanPhone)) {
        errors.push(`Telefone ${phone} já está cadastrado no sistema`);
        isDuplicate = true;
        duplicateCount++;
      } else if (filePhones.has(cleanPhone)) {
        errors.push(`Telefone ${phone} duplicado dentro do próprio arquivo`);
        isDuplicate = true;
        duplicateCount++;
      } else {
        filePhones.add(cleanPhone);
      }
    }

    const isValid = errors.length === 0;
    if (isValid) validCount++;
    else if (!isDuplicate) errorCount++;

    items.push({
      data: {
        userId,
        shortName: name.trim().split(' ')[0],
        name: name.trim(),
        tradeName: tradeName.trim() || undefined,
        phone: phone.trim(),
        whatsapp: phone.trim(),
        cpf: cpf.trim() || undefined,
        email: email.trim() || undefined,
        city: city.trim() || 'Caruaru',
        state: state.trim() || 'PE',
        deliveryLocation: street ? `${street.trim()}, ${number.trim() || 'S/N'}` : undefined,
        addresses: city || street ? [
          {
            id: `addr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            label: 'Entrega Principal',
            cep: cep.trim() || undefined,
            street: street.trim() || 'Rua não informada',
            number: number.trim() || 'S/N',
            neighborhood: neighborhood.trim() || undefined,
            city: city.trim() || 'Caruaru',
            state: state.trim() || 'PE',
            isDefault: true,
          }
        ] : [],
        notes: notes.trim() || undefined,
        status: 'active',
      },
      valid: isValid,
      errors,
      isDuplicate,
    });
  }

  return {
    items,
    result: {
      totalRows: rawRows.length,
      validCount,
      errorCount,
      duplicateCount,
      importedCount: 0,
    },
  };
}

export function validateProductsToImport(
  rawRows: Record<string, string>[],
  existingProducts: Product[],
  userId: string
): { items: ImportPreviewItem<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>[]; result: ImportResult } {
  const items: ImportPreviewItem<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>[] = [];
  const existingCodes = new Set(existingProducts.map((p) => p.code.toLowerCase().trim()));
  const fileCodes = new Set<string>();

  let validCount = 0;
  let errorCount = 0;
  let duplicateCount = 0;

  for (const row of rawRows) {
    const code = row['Codigo'] || row['codigo'] || row['SKU'] || row['sku'] || '';
    const name = row['Nome'] || row['nome'] || row['Descricao'] || row['descricao'] || row['Produto'] || '';
    const category = row['Categoria'] || row['categoria'] || 'Geral';
    const unit = row['Unidade'] || row['unidade'] || row['UN'] || 'un';
    const rawCost = (row['PrecoCusto'] || row['Custo'] || row['custo'] || '0').replace(',', '.');
    const rawSale = (row['PrecoVenda'] || row['Venda'] || row['venda'] || row['Preco'] || '0').replace(',', '.');
    const rawComm = (row['Comissao'] || row['comissao'] || '5').replace(',', '.');
    const supplierName = row['Fornecedor'] || row['fornecedor'] || '';

    const costPrice = parseFloat(rawCost) || 0;
    const salePrice = parseFloat(rawSale) || 0;
    const commissionRate = parseFloat(rawComm) || 5;

    const errors: string[] = [];
    if (!name.trim()) errors.push('Nome do produto é obrigatório');
    if (!code.trim()) errors.push('Código/SKU é obrigatório');
    if (salePrice <= 0) errors.push('Preço de venda deve ser maior que zero');

    const normCode = code.toLowerCase().trim();
    let isDuplicate = false;

    if (normCode) {
      if (existingCodes.has(normCode)) {
        errors.push(`Código/SKU ${code} já existe no seu catálogo`);
        isDuplicate = true;
        duplicateCount++;
      } else if (fileCodes.has(normCode)) {
        errors.push(`Código/SKU ${code} repetido dentro do mesmo arquivo`);
        isDuplicate = true;
        duplicateCount++;
      } else {
        fileCodes.add(normCode);
      }
    }

    const unitProfit = salePrice - costPrice;
    const profitMargin = salePrice > 0 ? (unitProfit / salePrice) * 100 : 0;

    const isValid = errors.length === 0;
    if (isValid) validCount++;
    else if (!isDuplicate) errorCount++;

    const cleanUnit = unit.trim() || 'un';
    const isDuzia = cleanUnit.toLowerCase().includes('duz') || cleanUnit.toLowerCase().includes('dúz');
    const salesUnit = (isDuzia ? 'duzia' : 'unidade') as any;
    const packQuantity = isDuzia ? 12 : 1;

    items.push({
      data: {
        userId,
        code: code.trim(),
        name: name.trim(),
        category: category.trim() || 'Geral',
        unit: cleanUnit,
        salesUnit,
        packQuantity,
        costPrice,
        salePrice,
        unitProfit,
        profitMargin,
        commissionRate,
        supplierName: supplierName.trim() || 'Importador',
        status: 'active',
      },
      valid: isValid,
      errors,
      isDuplicate,
    });
  }

  return {
    items,
    result: {
      totalRows: rawRows.length,
      validCount,
      errorCount,
      duplicateCount,
      importedCount: 0,
    },
  };
}

export function generateClientTemplateCsv(): string {
  return [
    'Nome;Fantasia;Telefone;CPF;Cidade;UF;Bairro;Rua;Numero;CEP;Observacoes',
    'Mercado Progresso Ltda;Super Progresso;(11) 98888-1111;12.345.678/0001-99;São Paulo;SP;Centro;Rua Direita;100;01002-000;Recebimento de manhã',
    'Mecânica São Judas ME;Mecânica São Judas;(11) 97777-2222;23.456.789/0001-88;Guarulhos;SP;Macedo;Av Tiradentes;550;07111-000;Cliente antigo',
  ].join('\n');
}

export function generateProductTemplateCsv(): string {
  return [
    'Codigo;Nome;Categoria;Unidade;PrecoCusto;PrecoVenda;Comissao;Fornecedor',
    'CX-501;Óleo Lubrificante 15W40 (Cx 12x1L);Lubrificantes;cx;180.00;240.00;8.0;Distribuidora Central',
    'FD-602;Aditivo Para Radiador (Fardo 6x1L);Aditivos;fardo;85.00;125.00;10.0;Distribuidora Central',
    'UN-703;Filtro de Óleo Blindado;Filtros;un;18.50;35.00;7.5;Distribuidora Central',
  ].join('\n');
}
