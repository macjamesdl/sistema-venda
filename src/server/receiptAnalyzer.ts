import { GoogleGenAI, Type } from '@google/genai';

export interface ReceiptOrderSummary {
  orderNumber: string;
  clientName: string;
  totalAmount: number;
  receivableExpected?: number;
}

export interface AnalyzeReceiptInput {
  fileBase64: string;
  mimeType: string;
  fileName?: string;
  userPrompt?: string;
  ordersSummary?: ReceiptOrderSummary[];
  previousExtraction?: Record<string, unknown> | null;
}

export interface ReceiptExtractionResult {
  date: string;
  amount: number;
  merchant: string;
  description: string;
  suggestedCategory: string;
  movementType: 'despesa_operacional' | 'recebimento_comissao' | 'pagamento_cliente_fornecedor';
  paymentMethod: string;
  orderNumber: string;
  notes: string;
  confidence: 'alta' | 'media' | 'baixa';
  assistantMessage: string;
}

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);

export function normalizeReceiptMimeType(mimeType: string): string {
  const cleaned = (mimeType || '').trim().toLowerCase();
  if (cleaned === 'image/jpg') return 'image/jpeg';
  return cleaned;
}

export function isSupportedReceiptMimeType(mimeType: string): boolean {
  return ALLOWED_MIME_TYPES.has((mimeType || '').trim().toLowerCase());
}

export async function analyzeReceiptWithGemini(
  input: AnalyzeReceiptInput
): Promise<{ extraction: ReceiptExtractionResult; model: string }> {
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
  if (!apiKey) {
    const err = new Error(
      'Chave de API Gemini não detectada no servidor interno. Verifique se a chave está vinculada em Settings > Secrets.'
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 503;
    err.code = 'MISSING_API_KEY';
    throw err;
  }

  const normalizedMime = normalizeReceiptMimeType(input.mimeType);
  if (!isSupportedReceiptMimeType(normalizedMime)) {
    const err = new Error(
      `Formato de arquivo não suportado (${input.mimeType || 'desconhecido'}). Envie PNG, JPG, WebP ou PDF.`
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 400;
    err.code = 'UNSUPPORTED_MIME_TYPE';
    throw err;
  }

  const cleanedBase64 = (input.fileBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanedBase64) {
    const err = new Error('Arquivo do comprovante vazio ou inválido.') as Error & {
      statusCode?: number;
      code?: string;
    };
    err.statusCode = 400;
    err.code = 'EMPTY_FILE';
    throw err;
  }

  const decodedBytes = Buffer.byteLength(cleanedBase64, 'base64');
  if (decodedBytes > 10 * 1024 * 1024) {
    const err = new Error('O comprovante excede o limite de 10 MB. Envie uma imagem ou PDF menor.') as Error & {
      statusCode?: number;
      code?: string;
    };
    err.statusCode = 413;
    err.code = 'FILE_TOO_LARGE';
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const todayIso = new Date().toISOString().split('T')[0];
  const ordersContext =
    Array.isArray(input.ordersSummary) && input.ordersSummary.length > 0
      ? input.ordersSummary
          .slice(0, 40)
          .map(
            (o) =>
              `#${o.orderNumber} - ${o.clientName} (Venda R$ ${Number(o.totalAmount || 0).toFixed(2)}${
                o.receivableExpected !== undefined
                  ? `, A Receber R$ ${Number(o.receivableExpected).toFixed(2)}`
                  : ''
              })`
          )
          .join('\n')
      : 'Sem lista resumida de pedidos enviada.';

  const previousJsonContext = input.previousExtraction
    ? `\nExtração anterior (para refinamento conforme nova mensagem do usuário):\n${JSON.stringify(
        input.previousExtraction,
        null,
        2
      )}`
    : '';

  const systemInstruction = `Você é o assistente financeiro inteligente do aplicativo "Meu Controle de Vendas", da empresa de representação comercial "Seu Fornecedor" (fornecedor parceiro principal: "Importador").

Sua tarefa é ler comprovantes (cupons fiscais, notas de posto de combustível, recibos de pedágio, refeições, hospedagem, manutenção veicular, ou comprovantes PIX/TED/boletos) em imagem ou PDF e extrair os campos estruturados com precisão em Português do Brasil.

Regras importantes:
1. "date": formato exato YYYY-MM-DD. Se o comprovante mostrar DD/MM/AAAA, converta para YYYY-MM-DD. Se não houver data legível, use "${todayIso}".
2. "amount": número decimal positivo (ex: 185.40). Se houver total pago e desconto, use o valor total efetivamente pago. Se ilegível, retorne 0.
3. "merchant": nome do estabelecimento, posto, concessionária de pedágio, restaurante, hotel, cliente ou banco favorecido/pagador.
4. "description": título claro e objetivo para lançamento financeiro (ex: "Abastecimento Posto BR - Rota Caruaru" ou "Repasse de comissão PIX - Importador").
5. "movementType":
   - Use "despesa_operacional" para gastos de viagem/campo (combustível, alimentação, pedágio, hospedagem, manutenção, telefonia).
   - Use "recebimento_comissao" se for um repasse/transferência do Importador ou do fornecedor para a Seu Fornecedor, ou se o usuário indicar que é recebimento de comissão.
   - Use "pagamento_cliente_fornecedor" se for um comprovante de pagamento de um cliente diretamente ao fornecedor Importador.
6. "suggestedCategory":
   - Quando movementType = "despesa_operacional", escolha EXATAMENTE UMA entre:
     "Combustível", "Alimentação / Refeição", "Pedágio", "Hospedagem / Viagem", "Manutenção Veicular", "Telefonia / Dados", "Outras despesas".
   - Quando movementType = "recebimento_comissao", use "Repasse de Comissão".
   - Quando movementType = "pagamento_cliente_fornecedor", use "Pagamento Cliente -> Fornecedor".
7. "paymentMethod":
   - Para despesas, prefira entre: "Cartão de Débito / PIX", "Dinheiro", "Cartão de Crédito Corporativo", "Vale / Faturado Posto".
   - Para repasses/recebimentos, prefira entre: "PIX", "TED / Transferência Bancária", "Depósito em Conta", "Cheque Fornecedor", "Dinheiro".
8. "orderNumber": se o texto/comprovante ou a mensagem do usuário mencionar algum pedido (ex: 1015 ou #1015), retorne apenas os dígitos (ex: "1015"). Caso contrário, retorne "".
9. "notes": inclua dados úteis encontrados no documento (CNPJ, nº cupom/NF, cidade, litros, placa/km, ID da transação PIX/NSU).
10. "confidence": "alta", "media" ou "baixa".
11. "assistantMessage": mensagem curta e amigável (1-3 frases) explicando o que foi extraído e orientando o usuário a revisar os dados antes de confirmar o lançamento.`;

  const promptText = [
    input.fileName ? `Arquivo enviado: ${input.fileName}` : '',
    input.userPrompt?.trim()
      ? `Mensagem / instrução do usuário: "${input.userPrompt.trim()}"`
      : 'Analise este comprovante e extraia todos os campos para lançamento financeiro.',
    `Pedidos ativos disponíveis para eventual vinculação:\n${ordersContext}`,
    previousJsonContext,
  ]
    .filter(Boolean)
    .join('\n\n');

  const requestConfig = {
    systemInstruction,
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        date: {
          type: Type.STRING,
          description: 'Data do comprovante no formato YYYY-MM-DD',
        },
        amount: {
          type: Type.NUMBER,
          description: 'Valor monetário total do comprovante em reais',
        },
        merchant: {
          type: Type.STRING,
          description: 'Nome do estabelecimento, favorecido, pagador ou fornecedor',
        },
        description: {
          type: Type.STRING,
          description: 'Descrição objetiva sugerida para o lançamento financeiro',
        },
        suggestedCategory: {
          type: Type.STRING,
          description: 'Categoria sugerida compatível com o módulo financeiro',
        },
        movementType: {
          type: Type.STRING,
          description:
            'Um dos valores: despesa_operacional, recebimento_comissao ou pagamento_cliente_fornecedor',
        },
        paymentMethod: {
          type: Type.STRING,
          description: 'Meio de pagamento identificado no comprovante',
        },
        orderNumber: {
          type: Type.STRING,
          description: 'Número do pedido vinculado se aplicável, ou string vazia',
        },
        notes: {
          type: Type.STRING,
          description: 'Detalhes adicionais extraídos do documento (cupom, CNPJ, PIX, observações)',
        },
        confidence: {
          type: Type.STRING,
          description: 'Nível de confiança da leitura: alta, media ou baixa',
        },
        assistantMessage: {
          type: Type.STRING,
          description: 'Resumo amigável em português explicando o que foi identificado',
        },
      },
    },
  };

  const contents = {
    parts: [
      {
        inlineData: {
          mimeType: normalizedMime,
          data: cleanedBase64,
        },
      },
      {
        text: promptText,
      },
    ],
  };

  let usedModel = 'gemini-4-argon';
  let response;

  const MODEL_CALL_TIMEOUT_MS = 25_000;
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const callModel = async (modelName: string) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        ai.models.generateContent({
          model: modelName,
          contents,
          config: requestConfig,
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            const timeoutErr = new Error(
              'A leitura do comprovante demorou mais que o esperado. Tente novamente.'
            ) as Error & { statusCode?: number; code?: string };
            timeoutErr.statusCode = 504;
            timeoutErr.code = 'AI_TIMEOUT';
            reject(timeoutErr);
          }, MODEL_CALL_TIMEOUT_MS);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const isTransientOrTierError = (err: any) => {
    const msg = String(err?.message || '');
    const status = err?.status || err?.statusCode;
    return (
      status === 403 ||
      status === 429 ||
      status === 503 ||
      status === 504 ||
      err?.code === 'AI_TIMEOUT' ||
      /RESOURCE_EXHAUSTED|PERMISSION_DENIED|UNAVAILABLE|high demand|overloaded|quota/i.test(msg)
    );
  };

  const modelsToTry = ['gemini-4-argon', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastError: any;

  for (let i = 0; i < modelsToTry.length; i++) {
    const candidate = modelsToTry[i];
    try {
      usedModel = candidate;
      response = await callModel(candidate);
      break;
    } catch (err: any) {
      lastError = err;
      const status = err?.status || err?.statusCode;
      const msg = String(err?.message || '');
      if (status === 503 || /UNAVAILABLE|high demand|overloaded/i.test(msg)) {
        await sleep(800);
        try {
          response = await callModel(candidate);
          break;
        } catch (retryErr: any) {
          lastError = retryErr;
          if (!isTransientOrTierError(retryErr) || i === modelsToTry.length - 1) {
            throw retryErr;
          }
        }
      } else if (!isTransientOrTierError(err) || i === modelsToTry.length - 1) {
        throw err;
      }
    }
  }

  if (!response) {
    throw lastError || new Error('Falha ao obter resposta do serviço Gemini.');
  }

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Partial<ReceiptExtractionResult>;

  const validMovementTypes = new Set([
    'despesa_operacional',
    'recebimento_comissao',
    'pagamento_cliente_fornecedor',
  ]);
  const movementType = validMovementTypes.has(String(parsed.movementType))
    ? (parsed.movementType as ReceiptExtractionResult['movementType'])
    : 'despesa_operacional';

  const validConfidence = new Set(['alta', 'media', 'baixa']);
  const confidence = validConfidence.has(String(parsed.confidence))
    ? (parsed.confidence as ReceiptExtractionResult['confidence'])
    : 'media';

  const extraction: ReceiptExtractionResult = {
    date:
      typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())
        ? parsed.date.trim()
        : todayIso,
    amount:
      typeof parsed.amount === 'number' && Number.isFinite(parsed.amount) && parsed.amount >= 0
        ? Number(parsed.amount.toFixed(2))
        : 0,
    merchant: (parsed.merchant || '').toString().trim() || 'Estabelecimento não identificado',
    description:
      (parsed.description || '').toString().trim() ||
      `Comprovante ${(parsed.merchant || '').toString().trim() || input.fileName || ''}`.trim(),
    suggestedCategory:
      (parsed.suggestedCategory || '').toString().trim() ||
      (movementType === 'despesa_operacional' ? 'Combustível' : 'Repasse de Comissão'),
    movementType,
    paymentMethod:
      (parsed.paymentMethod || '').toString().trim() ||
      (movementType === 'despesa_operacional' ? 'Cartão de Débito / PIX' : 'PIX'),
    orderNumber: (parsed.orderNumber || '').toString().replace(/[^\d]/g, '').trim(),
    notes: (parsed.notes || '').toString().trim(),
    confidence,
    assistantMessage:
      (parsed.assistantMessage || '').toString().trim() ||
      'Comprovante analisado. Revise os campos extraídos abaixo antes de preencher e confirmar o lançamento.',
  };

  return { extraction, model: usedModel };
}
