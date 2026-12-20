import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Package,
  DollarSign,
  AlertCircle,
  Image as ImageIcon,
  Upload,
  Trash2,
} from 'lucide-react';
import { Product } from '../../types';
import { useSales } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatPercentage } from '../../lib/formatters';
import { getDefaultGalpaoPrice, getProductPackQuantity } from '../../lib/orderCalculations';
import { uploadMediaAsset } from '../../lib/mediaStorage';
import { EASE_OUT_EXPO } from '../../lib/motion';

interface ProductModalProps {
  isOpen: boolean;
  product?: Product | null;
  onClose: () => void;
  onSuccess?: (productId: string) => void;
}

function normalizeUnitValue(product?: Product | null): string {
  if (!product) return 'duzia';
  const raw = (product.unit || '').toLowerCase().trim();
  if (product.salesUnit === 'duzia' || raw === 'duzia' || raw === 'dúzia' || raw === 'dz') {
    return 'duzia';
  }
  if (product.salesUnit === 'caixa' || raw === 'caixa' || raw === 'cx') return 'cx';
  if (product.salesUnit === 'pacote' || raw === 'pacote' || raw === 'pct') return 'pct';
  return product.unit || 'un';
}

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  product,
  onClose,
  onSuccess,
}) => {
  const { addProduct, updateProduct, suppliers } = useSales();
  const { profile } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [unit, setUnit] = useState('duzia');
  const [costPrice, setCostPrice] = useState<number | ''>('');
  const [salePrice, setSalePrice] = useState<number | ''>('');
  const [galpaoPrice, setGalpaoPrice] = useState<number | ''>('');
  const [isGalpaoManual, setIsGalpaoManual] = useState(false);
  const [commissionRate, setCommissionRate] = useState<number | ''>(profile?.defaultCommission || 7.5);
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState(profile?.supplierName || '');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [minOrderQty, setMinOrderQty] = useState(1);
  const [notes, setNotes] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  useEffect(() => {
    if (product) {
      const normUnit = normalizeUnitValue(product);
      const pack = getProductPackQuantity({ ...product, unit: normUnit });
      const lojista = product.lojistaPrice ?? product.salePrice ?? '';
      const autoGalpao = getDefaultGalpaoPrice(product.costPrice, pack);
      const hasCustomGalpao =
        product.galpaoPrice !== undefined &&
        product.galpaoPrice !== null &&
        product.galpaoPrice > 0 &&
        (autoGalpao === undefined || Math.abs(product.galpaoPrice - autoGalpao) > 0.009);

      setCode(product.code || '');
      setName(product.name || '');
      setDescription(product.description || '');
      setCategory(product.category || '');
      setPhotoUrl(product.photoUrl || '');
      setUnit(normUnit);
      setCostPrice(product.costPrice ?? '');
      setSalePrice(lojista);
      setGalpaoPrice(
        product.galpaoPrice !== undefined && product.galpaoPrice > 0
          ? product.galpaoPrice
          : autoGalpao ?? ''
      );
      setIsGalpaoManual(hasCustomGalpao);
      setCommissionRate(product.commissionRate ?? (profile?.defaultCommission || 7.5));
      const matchedSup =
        suppliers.find((s) => s.id === product.supplierId) ||
        suppliers.find(
          (s) => s.name.trim().toLowerCase() === (product.supplierName || '').trim().toLowerCase()
        );
      setSupplierId(matchedSup?.id || product.supplierId || '');
      setSupplierName(matchedSup?.name || product.supplierName || profile?.supplierName || 'Importador');
      setStatus(product.status || 'active');
      setMinOrderQty(product.minOrderQty || 1);
      setNotes(product.notes || '');
    } else {
      const defaultSup =
        suppliers.find((s) => s.name.trim().toLowerCase() === 'importador') || suppliers[0];
      setCode('');
      setName('');
      setDescription('');
      setCategory('');
      setPhotoUrl('');
      setUnit('duzia');
      setCostPrice('');
      setSalePrice('');
      setGalpaoPrice('');
      setIsGalpaoManual(false);
      setCommissionRate(profile?.defaultCommission || 7.5);
      setSupplierId(defaultSup?.id || '');
      setSupplierName(defaultSup?.name || profile?.supplierName || 'Importador');
      setStatus('active');
      setMinOrderQty(1);
      setNotes('');
    }
    setErrorMsg('');
  }, [product, isOpen, profile, suppliers]);

  if (!isOpen) return null;

  const isDozenUnit = unit === 'duzia' || unit === 'dúzia' || unit === 'dz';
  const currentPackQty = isDozenUnit ? 12 : 1;

  const handleCostChange = (rawVal: string) => {
    const parsed = rawVal === '' ? '' : parseFloat(rawVal);
    setCostPrice(parsed);
    if (!isGalpaoManual) {
      const autoVal = typeof parsed === 'number' && !isNaN(parsed)
        ? getDefaultGalpaoPrice(parsed, currentPackQty)
        : undefined;
      setGalpaoPrice(autoVal ?? '');
    }
  };

  const handleUnitChange = (newUnit: string) => {
    setUnit(newUnit);
    if (!isGalpaoManual && typeof costPrice === 'number' && costPrice > 0) {
      const nextPack = newUnit === 'duzia' ? 12 : 1;
      const autoVal = getDefaultGalpaoPrice(costPrice, nextPack);
      setGalpaoPrice(autoVal ?? '');
    }
  };

  const handleGalpaoChange = (rawVal: string) => {
    if (rawVal === '') {
      setGalpaoPrice('');
      setIsGalpaoManual(false);
      return;
    }
    const parsed = parseFloat(rawVal);
    setGalpaoPrice(isNaN(parsed) ? '' : parsed);
    setIsGalpaoManual(true);
  };

  const handleResetGalpaoAuto = () => {
    setIsGalpaoManual(false);
    const autoVal = typeof costPrice === 'number' && costPrice > 0
      ? getDefaultGalpaoPrice(costPrice, currentPackQty)
      : undefined;
    setGalpaoPrice(autoVal ?? '');
  };

  const numSale = typeof salePrice === 'number' && !isNaN(salePrice) ? salePrice : 0;
  const hasCost = typeof costPrice === 'number' && !isNaN(costPrice) && costPrice > 0;
  const numCost = hasCost ? costPrice : 0;
  const autoGalpaoComputed = hasCost ? getDefaultGalpaoPrice(numCost, currentPackQty) : undefined;
  const numGalpao =
    typeof galpaoPrice === 'number' && !isNaN(galpaoPrice) && galpaoPrice > 0
      ? galpaoPrice
      : autoGalpaoComputed ?? 0;

  const unitProfit = hasCost ? numSale - numCost : 0;
  const profitMargin = hasCost && numSale > 0 ? (unitProfit / numSale) * 100 : 0;
  const galpaoProfit = hasCost && numGalpao > 0 ? numGalpao - numCost : 0;
  const galpaoMargin = hasCost && numGalpao > 0 ? (galpaoProfit / numGalpao) * 100 : 0;
  const commissionVal = (numSale * (typeof commissionRate === 'number' ? commissionRate : 0)) / 100;

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingPhoto(true);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'products',
        itemId: product?.id || code || 'prd',
        preset: 'product',
      });
      setPhotoUrl(uploaded.url);
      setErrorMsg('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível processar a imagem.');
    } finally {
      setIsUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setErrorMsg('Informe o Código ou SKU do produto.');
      return;
    }
    if (!name.trim()) {
      setErrorMsg('Informe o nome do produto.');
      return;
    }
    if (salePrice === '' || Number(salePrice) <= 0) {
      setErrorMsg('Informe um Preço Lojista válido maior que zero.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const salesUnit = (unit === 'duzia' ? 'duzia' : unit === 'pct' || unit === 'pacote' ? 'pacote' : unit === 'cx' || unit === 'caixa' ? 'caixa' : 'unidade') as any;
      const packQuantity = salesUnit === 'duzia' ? 12 : 1;
      const numericLojista = Number(salePrice);
      const numericGalpao =
        typeof galpaoPrice === 'number' && !isNaN(galpaoPrice) && galpaoPrice > 0
          ? Number(galpaoPrice.toFixed(2))
          : hasCost
          ? getDefaultGalpaoPrice(numCost, packQuantity)
          : undefined;

      const matchedSup =
        suppliers.find((s) => s.id === supplierId) ||
        suppliers.find(
          (s) => s.name.trim().toLowerCase() === supplierName.trim().toLowerCase()
        );
      const resolvedSupplierName =
        matchedSup?.name ||
        (supplierName.trim() && !/global\s*imports/i.test(supplierName.trim())
          ? supplierName.trim()
          : profile?.supplierName && !/global\s*imports/i.test(profile.supplierName)
          ? profile.supplierName
          : 'Importador');

      const data = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim() || undefined,
        category: category.trim() || 'Geral',
        photoUrl: photoUrl.trim() || undefined,
        salesUnit,
        packQuantity,
        unit: unit === 'duzia' ? 'dúzia' : unit.trim() || 'un',
        costPrice: hasCost ? Number(costPrice) : undefined,
        salePrice: numericLojista,
        lojistaPrice: numericLojista,
        galpaoPrice: numericGalpao,
        unitProfit,
        profitMargin,
        commissionRate: typeof commissionRate === 'number' ? commissionRate : 5,
        supplierId: matchedSup?.id || supplierId || undefined,
        supplierName: resolvedSupplierName,
        status,
        minOrderQty: minOrderQty || 1,
        notes: notes.trim() || undefined,
      };

      let productId = product?.id;
      if (product) {
        await updateProduct(product.id, data);
      } else {
        productId = await addProduct(data);
      }

      setIsSubmitting(false);
      onClose();
      if (onSuccess && productId) onSuccess(productId);
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMsg(err?.message || 'Erro ao salvar produto.');
    }
  };

  const inputClass =
    'bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 outline-none transition-colors duration-300';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-0 sm:p-5 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
        className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-none sm:rounded-[24px] max-w-2xl w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col shadow-2xl border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300"
      >
        {/* Header */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-white/10"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-cyan-400/15 text-cyan-300 border border-cyan-400/30 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {product ? 'Editar Produto' : 'Novo Produto no Catálogo'}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-300/80 truncate">
                Cadastro com cálculo automático de lucro e margem percentual
              </p>
            </div>
          </div>
          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
            {errorMsg && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs rounded-2xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Código e Nome */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Código / SKU *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: SKU-101"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  className={`${inputClass} uppercase font-mono`}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Nome do Produto *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Óleo Sintético 5W30 (Caixa c/ 12x1L)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                />
                {product && (
                  <p className="text-[11px] text-[var(--text-muted)] mt-1">
                    Alterar o nome atualiza automaticamente apenas o nome deste produto nas notas anteriores e futuras (preços, custos e código permanecem intactos).
                  </p>
                )}
              </div>
            </div>

            {/* Descrição */}
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                Descrição do Item
              </label>
              <textarea
                rows={2}
                placeholder="Detalhes técnicos, aplicação, especificações para o cliente..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={`${inputClass} resize-none`}
              />
            </div>

            {/* Categoria, Unidade e Fornecedor */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Categoria
                </label>
                <input
                  type="text"
                  placeholder="Ex: Lubrificantes, Peças..."
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Unidade de Medida
                </label>
                <select
                  value={unit}
                  onChange={(e) => handleUnitChange(e.target.value)}
                  className={inputClass}
                >
                  <option value="duzia">Dúzia (12 peças)</option>
                  <option value="un">Unidade (un)</option>
                  <option value="cx">Caixa (cx)</option>
                  <option value="fardo">Fardo</option>
                  <option value="kit">Kit</option>
                  <option value="kg">Quilo (kg)</option>
                  <option value="pct">Pacote (pct)</option>
                  <option value="lt">Litro (lt)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Fornecedor Responsável
                </label>
                <select
                  value={supplierId || supplierName}
                  onChange={(e) => {
                    const val = e.target.value;
                    const chosen = suppliers.find((s) => s.id === val || s.name === val);
                    if (chosen) {
                      setSupplierId(chosen.id);
                      setSupplierName(chosen.name);
                    } else {
                      setSupplierId('');
                      setSupplierName(val);
                    }
                  }}
                  className={`${inputClass} font-semibold`}
                >
                  {suppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name}{sup.status === 'inactive' ? ' (Inativo)' : ''}
                    </option>
                  ))}
                  {supplierName &&
                    !suppliers.some(
                      (s) =>
                        s.id === supplierId ||
                        s.name.trim().toLowerCase() === supplierName.trim().toLowerCase()
                    ) && (
                      <option value={supplierName}>{supplierName}</option>
                    )}
                </select>
              </div>
            </div>

            {/* Foto do Produto (URL ou Upload) */}
            <div className="bg-[var(--bg-subtle)] p-3.5 rounded-2xl border border-[var(--border-hairline)] space-y-2.5">
              <label className="text-xs font-semibold text-[var(--text-secondary)] block">
                Foto do Produto
              </label>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                {photoUrl ? (
                  <div className="relative w-32 aspect-[3/2] rounded-xl border border-[var(--border-hairline)] overflow-hidden bg-white p-1 shrink-0 group">
                    <img src={photoUrl} alt="Foto do produto" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => setPhotoUrl('')}
                      className="absolute inset-0 bg-slate-950/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      title="Remover foto"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="w-32 aspect-[3/2] rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-muted)] shrink-0">
                    <ImageIcon className="w-6 h-6" />
                  </div>
                )}

                <div className="flex-1 w-full space-y-2">
                  <input
                    type="text"
                    placeholder="URL da imagem (https://...)"
                    value={photoUrl.startsWith('data:') ? 'Imagem carregada do computador' : photoUrl}
                    onChange={(e) => setPhotoUrl(e.target.value)}
                    disabled={photoUrl.startsWith('data:')}
                    className={inputClass}
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="file"
                      ref={fileInputRef}
                      accept="image/*"
                      onChange={handleImageUpload}
                      disabled={isUploadingPhoto}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isUploadingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] hover:border-cyan-400/40 px-3.5 py-1.5 rounded-full flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5 text-cyan-500" />
                      <span>{isUploadingPhoto ? 'Enviando foto...' : 'Carregar do Dispositivo'}</span>
                    </button>
                    {photoUrl && (
                      <button
                        type="button"
                        onClick={() => setPhotoUrl('')}
                        className="text-xs text-rose-500 hover:underline cursor-pointer"
                      >
                        Limpar Foto
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Bloco Âncora de Preços (Lojista vs Galpão), Lucro Unitário e Margem Percentual */}
            <div
              style={{ background: 'var(--bg-anchor)' }}
              className="text-white p-4 rounded-[20px] border border-cyan-400/20 space-y-3.5 shadow-lg shadow-slate-950/15"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 pb-2.5">
                <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                  <DollarSign className="w-4 h-4 shrink-0" />
                  <span>Tabelas de Preço & Margens</span>
                </span>
                <span className="text-[10px] text-slate-300/80">
                  {isDozenUnit ? 'Valores por dúzia (12 pçs)' : `Valores por ${unit}`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] text-slate-300 font-medium block mb-1">
                    Preço de Custo (R$)
                  </label>
                  <input
                    type="number"
                    data-editable-plain="true"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={costPrice}
                    onChange={(e) => handleCostChange(e.target.value)}
                    className="w-full bg-white/10 border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-bold placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 outline-none num-tabular"
                  />
                  {isDozenUnit && typeof costPrice === 'number' && costPrice > 0 ? (
                    <span className="text-[10px] text-slate-300/80 block mt-1 num-tabular">
                      = {formatCurrency(costPrice / 12)} / peça
                    </span>
                  ) : null}
                </div>

                <div>
                  <label className="text-[11px] text-cyan-300 font-semibold block mb-1">
                    Preço Lojista (R$) *
                  </label>
                  <input
                    type="number"
                    data-editable-plain="true"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={salePrice}
                    onChange={(e) =>
                      setSalePrice(e.target.value === '' ? '' : parseFloat(e.target.value))
                    }
                    className="w-full bg-white/12 border border-cyan-400/60 rounded-xl px-3 py-2 text-xs text-white font-bold placeholder:text-slate-400 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/30 outline-none num-tabular"
                  />
                  {isDozenUnit && typeof salePrice === 'number' && salePrice > 0 ? (
                    <span className="text-[10px] text-cyan-300/85 block mt-1 num-tabular">
                      = {formatCurrency(salePrice / 12)} / peça
                    </span>
                  ) : null}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="text-[11px] text-amber-300 font-semibold">
                      Preço Galpão (R$)
                    </label>
                    {isGalpaoManual && hasCost && (
                      <button
                        type="button"
                        data-plain="true"
                        onClick={handleResetGalpaoAuto}
                        className="text-[9px] text-amber-300 hover:text-amber-200 underline cursor-pointer"
                        title="Restaurar cálculo automático (Custo + R$ 0,50/peça)"
                      >
                        Auto (+0,50/pç)
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    data-editable-plain="true"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder={autoGalpaoComputed ? autoGalpaoComputed.toFixed(2) : 'Custo + 0,50/pç'}
                    value={galpaoPrice}
                    onChange={(e) => handleGalpaoChange(e.target.value)}
                    className="w-full bg-white/10 border border-amber-400/50 rounded-xl px-3 py-2 text-xs text-white font-bold placeholder:text-slate-400 focus:border-amber-300 focus:ring-2 focus:ring-amber-400/25 outline-none num-tabular"
                  />
                  {hasCost && numGalpao > 0 ? (
                    <span className="text-[10px] text-amber-300/85 block mt-1 num-tabular">
                      {isDozenUnit ? `= ${formatCurrency(numGalpao / 12)} / peça` : '+ R$ 0,50/pç'}
                      {!isGalpaoManual ? ' (Auto)' : ' (Manual)'}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-300/75 block mt-1">
                      Padrão: Custo + R$ 0,50/pç
                    </span>
                  )}
                </div>

                <div>
                  <label className="text-[11px] text-slate-300 font-medium block mb-1">
                    Comissão Vendedor (%)
                  </label>
                  <input
                    type="number"
                    data-editable-plain="true"
                    inputMode="decimal"
                    step="0.1"
                    placeholder="7.5"
                    value={commissionRate}
                    onChange={(e) =>
                      setCommissionRate(e.target.value === '' ? '' : parseFloat(e.target.value))
                    }
                    className="w-full bg-white/10 border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-bold placeholder:text-slate-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 outline-none num-tabular"
                  />
                </div>
              </div>

              {/* Resultados calculados */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2.5 border-t border-white/10 text-center">
                <div className="bg-white/6 p-2.5 rounded-xl border border-white/10">
                  <span className="text-[10px] text-slate-300/80 block uppercase font-semibold">
                    Margem Lojista
                  </span>
                  <span
                    className={`text-sm font-bold mt-0.5 block num-tabular ${
                      !hasCost ? 'text-amber-300' : unitProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {hasCost ? formatCurrency(unitProfit) : 'A configurar'}
                  </span>
                  {hasCost && isDozenUnit && (
                    <span className="text-[10px] text-emerald-300/80 block num-tabular">
                      +{formatCurrency(unitProfit / 12)}/pç
                    </span>
                  )}
                </div>

                <div className="bg-white/6 p-2.5 rounded-xl border border-white/10">
                  <span className="text-[10px] text-slate-300/80 block uppercase font-semibold">
                    % Lojista
                  </span>
                  <span
                    className={`text-sm font-bold mt-0.5 block num-tabular ${
                      !hasCost ? 'text-amber-300' : profitMargin >= 0 ? 'text-cyan-300' : 'text-rose-400'
                    }`}
                  >
                    {hasCost ? formatPercentage(profitMargin) : '—'}
                  </span>
                </div>

                <div className="bg-white/6 p-2.5 rounded-xl border border-amber-400/20">
                  <span className="text-[10px] text-amber-300/90 block uppercase font-semibold">
                    Margem Galpão
                  </span>
                  <span
                    className={`text-sm font-bold mt-0.5 block num-tabular ${
                      !hasCost ? 'text-slate-400' : galpaoProfit >= 0 ? 'text-amber-300' : 'text-rose-400'
                    }`}
                  >
                    {hasCost && numGalpao > 0 ? formatCurrency(galpaoProfit) : '—'}
                  </span>
                  {hasCost && numGalpao > 0 && (
                    <span className="text-[10px] text-amber-200/80 block num-tabular">
                      {isDozenUnit
                        ? `+${formatCurrency(galpaoProfit / 12)}/pç (${formatPercentage(galpaoMargin)})`
                        : formatPercentage(galpaoMargin)}
                    </span>
                  )}
                </div>

                <div className="bg-white/6 p-2.5 rounded-xl border border-white/10">
                  <span className="text-[10px] text-slate-300/80 block uppercase font-semibold">
                    Ref. Comissão (%)
                  </span>
                  <span className="text-sm font-bold text-cyan-200 mt-0.5 block num-tabular">
                    {formatCurrency(commissionVal)}
                  </span>
                </div>
              </div>
            </div>

            {/* Status Ativo / Inativo e Quantidade Mínima */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Status do Produto no Catálogo
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                  className={`${inputClass} font-semibold`}
                >
                  <option value="active">Ativo (Disponível para venda)</option>
                  <option value="inactive">Inativo (Pausado)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Quantidade Mínima de Venda
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={minOrderQty}
                  onChange={(e) => setMinOrderQty(Math.max(1, parseInt(e.target.value) || 1))}
                  className={`${inputClass} num-tabular`}
                />
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 pt-3.5 sm:py-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-6 py-2.5 rounded-full text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <span>Salvando no Firestore...</span>
              ) : (
                <span>{product ? 'Atualizar Produto' : 'Cadastrar Produto'}</span>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
