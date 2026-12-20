import { Cliente, Produto, Fornecedor, Pedido } from '../types';
import { CATALOG_PRODUCTS } from '../data/catalogProducts';
import { ALL_INITIAL_CLIENTS, ALL_INITIAL_ORDERS } from '../data/allOrdersAndClients';

export const INITIAL_SUPPLIER: Omit<Fornecedor, 'createdAt' | 'updatedAt'> = {
  id: 'forn_global_imports',
  userId: '',
  name: 'Importador',
  cnpj: '12.345.678/0001-90',
  contactName: '',
  phone: '',
  whatsapp: '',
  email: '',
  address: 'Centro de Distribuição e Importação',
  notes: 'Empresa importadora/fornecedora parceira responsável pelo faturamento e despacho dos pedidos.',
  status: 'active',
};

export const INITIAL_SUPPLIERS: Omit<Fornecedor, 'createdAt' | 'updatedAt'>[] = [
  INITIAL_SUPPLIER,
  {
    id: 'forn_caio',
    userId: '',
    name: 'Caio',
    cnpj: '',
    contactName: '',
    phone: '',
    whatsapp: '',
    email: '',
    address: '',
    notes: 'Fornecedor parceiro — linha masculina poliamida e algodão fio 30.1.',
    status: 'active',
  },
  {
    id: 'forn_manuel_kiwi',
    userId: '',
    name: 'Manuel Kiwi',
    cnpj: '',
    contactName: '',
    phone: '',
    whatsapp: '',
    email: '',
    address: '',
    notes: 'Fornecedor parceiro — linha tricô (shorts e calça Solis).',
    status: 'active',
  },
  {
    id: 'forn_daniel',
    userId: '',
    name: 'Daniel',
    cnpj: '',
    contactName: '',
    phone: '',
    whatsapp: '',
    email: '',
    address: '',
    notes: 'Fornecedor parceiro — linha Dry Fit Colmeia.',
    status: 'active',
  },
];

export const INITIAL_CLIENTS: Omit<Cliente, 'createdAt' | 'updatedAt'>[] = ALL_INITIAL_CLIENTS;

export const INITIAL_PRODUCTS: Omit<Produto, 'createdAt' | 'updatedAt'>[] = CATALOG_PRODUCTS;

export const INITIAL_ORDERS: Omit<Pedido, 'createdAt' | 'updatedAt'>[] = ALL_INITIAL_ORDERS;
