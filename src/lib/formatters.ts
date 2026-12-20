/**
 * Utilitários de formatação e máscaras para moeda brasileira, telefones, CEP e busca ViaCEP
 */

export const formatCurrency = (val: number | undefined | null): string => {
  const num = typeof val === 'number' && !isNaN(val) ? val : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(num);
};

export const formatPercentage = (val: number | undefined | null): string => {
  const num = typeof val === 'number' && !isNaN(val) ? val : 0;
  return `${num.toFixed(1).replace('.', ',')}%`;
};

export const cleanDigits = (val: string | undefined | null): string => {
  if (!val) return '';
  return val.replace(/\D/g, '');
};

export const formatPhone = (val: string | undefined | null): string => {
  if (!val) return '';
  const digits = cleanDigits(val);
  if (digits.length <= 10) {
    // (11) 4444-5555
    return digits.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3').replace(/-$/, '');
  }
  // (11) 98888-7777
  return digits.slice(0, 11).replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3').replace(/-$/, '');
};

export const formatCep = (val: string | undefined | null): string => {
  if (!val) return '';
  const digits = cleanDigits(val).slice(0, 8);
  return digits.replace(/(\d{5})(\d{0,3})/, '$1-$2').replace(/-$/, '');
};

export const formatCpfCnpj = (val: string | undefined | null): string => {
  if (!val) return '';
  const digits = cleanDigits(val);
  if (digits.length <= 11) {
    // CPF: 000.000.000-00
    return digits
      .replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, '$1.$2.$3-$4')
      .replace(/\.-$/, '')
      .replace(/-$/, '');
  }
  // CNPJ: 00.000.000/0000-00
  return digits
    .slice(0, 14)
    .replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})/, '$1.$2.$3/$4-$5')
    .replace(/\/-$/, '')
    .replace(/-$/, '');
};

export interface ViaCepResult {
  cep: string;
  logradouro: string;
  complemento: string;
  bairro: string;
  localidade: string;
  uf: string;
  erro?: boolean;
}

export async function fetchAddressByCep(cep: string): Promise<{
  street: string;
  neighborhood: string;
  city: string;
  state: string;
} | null> {
  const digits = cleanDigits(cep);
  if (digits.length !== 8) return null;

  try {
    const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
    if (!res.ok) return null;
    const data: ViaCepResult = await res.json();
    if (data.erro) return null;

    return {
      street: data.logradouro || '',
      neighborhood: data.bairro || '',
      city: data.localidade || '',
      state: data.uf || '',
    };
  } catch (err) {
    console.warn('Erro ao consultar ViaCEP:', err);
    return null;
  }
}
