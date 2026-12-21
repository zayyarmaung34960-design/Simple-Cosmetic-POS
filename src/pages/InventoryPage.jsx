import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Plus,
  Search,
  Edit,
  Trash2,
  FileSpreadsheet,
  AlertTriangle,
  Layers,
  CheckSquare,
  X,
  Printer,
  Download,
  ScanBarcode,
  Truck,
  FlaskConical,
  Clock,
  CheckCircle,
} from 'lucide-react';
import { db } from '../firebase/firebase.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import {
  formatDateTime,
  formatMMK,
  generateBarcode,
  generateIdempotencyKey,
  getExpiryStatus,
  getTodayStr,
  toInt,
} from '../utils/formatters.js';
import { logAuditEvent } from '../utils/audit.js';
import { exportToExcel } from '../utils/exportUtils.js';
import { printOrDownloadBarcodeSticker } from '../utils/barcodeUtils.js';
import { sendShopNotification } from '../utils/notifications.js';
import PinConfirmModal from '../components/PinConfirmModal.jsx';

export default function InventoryPage() {
  const {
    shop,
    branches,
    activeBranch,
    isAllBranchesView,
    userProfile,
    customizer,
    can,
  } = useAuth();
  const [subTab, setSubTab] = useState('stock'); // 'stock' | 'transfers' | 'writeoff'
  const [products, setProducts] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [writeoffs, setWriteoffs] = useState([]);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'low' | 'expiring' | 'expired'

  const branchId = activeBranch?.id || 'main';
  const canEditStock = can('canAddEditStock');
  const canDeleteStock = can('canDeleteStock');
  const canSeeCost = can('canViewCostPrice');
  const canTransfer = can('canTransferStock');
  const canTester = can('canManageTesterWriteOff');

  // Product Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [customBrand, setCustomBrand] = useState('');
  const [skinType, setSkinType] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [retailPrice, setRetailPrice] = useState('');
  const [branchPriceOverride, setBranchPriceOverride] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [wholesaleMinQty, setWholesaleMinQty] = useState('3');
  const [lowStockThreshold, setLowStockThreshold] = useState('3');
  const [variants, setVariants] = useState([]);
  const [newShade, setNewShade] = useState('');
  const [newVolume, setNewVolume] = useState('');
  const [newBatchNo, setNewBatchNo] = useState('');
  const [newExpiry, setNewExpiry] = useState('');
  const [newQty, setNewQty] = useState('10');
  const [saving, setSaving] = useState(false);

  // Transfer Modal
  const [transferModal, setTransferModal] = useState(null); // { product, variant }
  const [toBranchId, setToBranchId] = useState('');
  const [transferQty, setTransferQty] = useState('1');
  const [transferNote, setTransferNote] = useState('');

  // Tester / Write-off Modal
  const [writeoffModal, setWriteoffModal] = useState(null); // { product, variant }
  const [woType, setWoType] = useState('tester'); // 'tester' | 'sample' | 'damaged' | 'expired'
  const [woQty, setWoQty] = useState('1');
  const [woReason, setWoReason] = useState('');

  // Sticker Modal & Stock Count & PIN
  const [stickerTarget, setStickerTarget] = useState(null);
  const [stickerCopies, setStickerCopies] = useState('4');
  const [countModalOpen, setCountModalOpen] = useState(false);
  const [countInputs, setCountInputs] = useState({});
  const [pinModal, setPinModal] = useState({ open: false, title: '', action: null });

  useEffect(() => {
    if (!shop?.id) return;
    const u1 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'products'), where('isDeleted', '!=', true)),
      (snap) => setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u2 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'stock_transfers'), orderBy('createdAt', 'desc')),
      (snap) => setTransfers(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u3 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'tester_writeoffs'), orderBy('createdAt', 'desc')),
      (snap) => setWriteoffs(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => { u1(); u2(); u3(); };
  }, [shop?.id]);

  const getVariantQty = (v) => {
    if (isAllBranchesView) {
      if (v.branchStock) return Object.values(v.branchStock).reduce((s, q) => s + toInt(q), 0);
      return toInt(v.stockQty);
    }
    return toInt(v.branchStock?.[branchId] ?? (branchId === 'main' ? v.stockQty : 0));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const th = toInt(p.lowStockThreshold || customizer.defaultLowStockThreshold || 3);
      if (filterMode === 'low') {
        if (!(p.variants || []).some((v) => getVariantQty(v) <= th)) return false;
      } else if (filterMode === 'expiring') {
        if (
          !(p.variants || []).some((v) => {
            if (getVariantQty(v) <= 0 || !v.expiryDate) return false;
            const st = getExpiryStatus(v.expiryDate, customizer.expiryAlertDays).level;
            return st === 'critical' || st === 'warning' || st === 'notice';
          })
        ) return false;
      } else if (filterMode === 'expired') {
        if (
          !(p.variants || []).some((v) => {
            if (getVariantQty(v) <= 0 || !v.expiryDate) return false;
            return getExpiryStatus(v.expiryDate, customizer.expiryAlertDays).level === 'expired';
          })
        ) return false;
      }

      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.variants || []).some((v) => (v.barcode || '').includes(q) || (v.batchNo || '').toLowerCase().includes(q))
      );
    });
  }, [products, search, filterMode, isAllBranchesView, branchId, customizer]);

  const requirePinOrRun = (title, fn) => {
    if (customizer.securityPinEnabled === false) {
      fn();
    } else {
      setPinModal({ open: true, title, action: fn });
    }
  };

  const openAddModal = () => {
    setEditingProd(null);
    setName('');
    setCategory((customizer.categories || [])[0] || 'Skincare');
    setCustomCategory('');
    setBrand((customizer.brands || [])[0] || 'COSRX');
    setCustomBrand('');
    setSkinType((customizer.skinTypes || [])[6] || 'All Skin Types');
    setCostPrice('');
    setRetailPrice('');
    setBranchPriceOverride('');
    setWholesalePrice('');
    setWholesaleMinQty('3');
    setLowStockThreshold(String(customizer.defaultLowStockThreshold || 3));
    setNewShade((customizer.shades || [])[0] || 'Standard');
    setNewVolume((customizer.volumes || [])[2] || '50ml');
    setNewBatchNo('');
    setNewExpiry('');
    setNewQty('10');
    setVariants([
      {
        sku: `SKU-${Date.now().toString().slice(-5)}`,
        barcode: generateBarcode(),
        shade: (customizer.shades || [])[0] || 'Standard',
        volume: (customizer.volumes || [])[2] || '50ml',
        batchNo: '',
        expiryDate: '',
        branchStock: { [branchId]: 10 },
        stockQty: 10,
      },
    ]);
    setModalOpen(true);
  };

  const openEditWithPin = (prod) => {
    requirePinOrRun('စတော့ / ဈေးနှုန်း ပြင်ဆင်ရန် PIN ထည့်ပါ', () => {
      setEditingProd(prod);
      setName(prod.name || '');
      const cats = customizer.categories || [];
      setCategory(cats.includes(prod.category) ? prod.category : '__CUSTOM__');
      setCustomCategory(cats.includes(prod.category) ? '' : prod.category || '');
      const brands = customizer.brands || [];
      setBrand(brands.includes(prod.brand) ? prod.brand : '__CUSTOM__');
      setCustomBrand(brands.includes(prod.brand) ? '' : prod.brand || '');
      setSkinType(prod.skinType || 'All Skin Types');
      setCostPrice(String(prod.costPrice || ''));
      setRetailPrice(String(prod.retailPrice || ''));
      setBranchPriceOverride(prod.branchRetailPrice?.[branchId] ? String(prod.branchRetailPrice[branchId]) : '');
      setWholesalePrice(String(prod.wholesalePrice || ''));
      setWholesaleMinQty(String(prod.wholesaleMinQty || '3'));
      setLowStockThreshold(String(prod.lowStockThreshold || '3'));
      setVariants(
        (prod.variants || []).map((v) => ({
          ...v,
          branchStock: v.branchStock || { main: toInt(v.stockQty) },
        }))
      );
      setModalOpen(true);
    });
  };

  const deleteWithPin = (prod) => {
    requirePinOrRun(`"${prod.name}" ကို ဖျက်ရန် PIN ထည့်ပါ`, async () => {
      await updateDoc(doc(db, 'shops', shop.id, 'products', prod.id), {
        isDeleted: true,
        deletedAt: serverTimestamp(),
      });
      await logAuditEvent({
        shopId: shop.id,
        branchId,
        branchName: activeBranch?.name,
        userProfile,
        action: 'STOCK_SOFT_DELETE',
        targetCollection: 'products',
        targetId: prod.id,
        summary: `Deleted product ${prod.name}`,
      });
    });
  };

  const addVariantRow = () => {
    setVariants((prev) => [
      ...prev,
      {
        sku: `SKU-${Date.now().toString().slice(-5)}-${prev.length + 1}`,
        barcode: generateBarcode(),
        shade: newShade.trim() || 'Standard',
        volume: newVolume.trim() || 'Full Size',
        batchNo: newBatchNo.trim(),
        expiryDate: newExpiry,
        branchStock: { [branchId]: Math.max(0, toInt(newQty)) },
        stockQty: Math.max(0, toInt(newQty)),
      },
    ]);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (variants.length === 0) {
      alert('Variant (Shade/Volume) အနည်းဆုံး ၁ ခု ထည့်ပါ။');
      return;
    }
    setSaving(true);
    try {
      const finalCategory = category === '__CUSTOM__' ? customCategory.trim() || 'Other' : category;
      const finalBrand = brand === '__CUSTOM__' ? customBrand.trim() || 'Local' : brand;
      const cleanVariants = variants.map((v) => {
        const bs = { ...(v.branchStock || {}) };
        const totalV = Object.values(bs).reduce((s, q) => s + Math.max(0, toInt(q)), 0);
        return {
          sku: v.sku || `SKU-${Date.now()}`,
          barcode: v.barcode || generateBarcode(),
          shade: String(v.shade || 'Standard').trim(),
          volume: String(v.volume || '').trim(),
          batchNo: String(v.batchNo || '').trim(),
          expiryDate: String(v.expiryDate || '').trim(),
          branchStock: bs,
          stockQty: totalV,
        };
      });
      const totalStock = cleanVariants.reduce((sum, v) => sum + v.stockQty, 0);
      const nextBranchPrices = { ...(editingProd?.branchRetailPrice || {}) };
      if (branchPriceOverride.trim()) {
        nextBranchPrices[branchId] = toInt(branchPriceOverride);
      } else {
        delete nextBranchPrices[branchId];
      }

      const payload = {
        name: name.trim(),
        category: finalCategory,
        brand: finalBrand,
        skinType,
        costPrice: toInt(costPrice),
        retailPrice: toInt(retailPrice),
        branchRetailPrice: nextBranchPrices,
        wholesalePrice: toInt(wholesalePrice),
        wholesaleMinQty: Math.max(1, toInt(wholesaleMinQty || 3)),
        lowStockThreshold: Math.max(1, toInt(lowStockThreshold || 3)),
        variants: cleanVariants,
        barcodes: cleanVariants.map((v) => v.barcode),
        totalStock,
        isDeleted: false,
        updatedAt: serverTimestamp(),
      };

      if (editingProd) {
        await updateDoc(doc(db, 'shops', shop.id, 'products', editingProd.id), payload);
        await logAuditEvent({
          shopId: shop.id,
          branchId,
          branchName: activeBranch?.name,
          userProfile,
          action: 'STOCK_EDIT',
          targetCollection: 'products',
          targetId: editingProd.id,
          summary: `Edited ${payload.name} (Total Stock: ${totalStock})`,
        });
      } else {
        const ref = await addDoc(collection(db, 'shops', shop.id, 'products'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logAuditEvent({
          shopId: shop.id,
          branchId,
          branchName: activeBranch?.name,
          userProfile,
          action: 'STOCK_CREATE',
          targetCollection: 'products',
          targetId: ref.id,
          summary: `Created ${payload.name} (${totalStock} pcs)`,
        });
      }
      setModalOpen(false);
    } catch (err) {
      alert(err?.message || 'သိမ်းဆည်းရာတွင် အမှားဖြစ်ပွားပါသည်။');
    } finally {
      setSaving(false);
    }
  };

  // Inter-Branch Stock Transfer Dispatch
  const handleDispatchTransfer = async (e) => {
    e.preventDefault();
    if (!transferModal || !toBranchId || toBranchId === branchId) return;
    const { product, variant } = transferModal;
    const qty = Math.max(1, toInt(transferQty));
    const currentAvail = toInt(variant.branchStock?.[branchId] ?? (branchId === 'main' ? variant.stockQty : 0));
    if (qty > currentAvail) {
      alert(`ဤဆိုင်ခွဲတွင် လက်ကျန် (${currentAvail}) သာ ရှိပါသည်။`);
      return;
    }

    const destBranch = branches.find((b) => b.id === toBranchId);
    const trKey = generateIdempotencyKey('TR');
    const batch = writeBatch(db);

    const updatedVariants = (product.variants || []).map((v) => {
      if (v.sku !== variant.sku) return v;
      const bs = { ...(v.branchStock || { main: toInt(v.stockQty) }) };
      bs[branchId] = Math.max(0, toInt(bs[branchId] || 0) - qty);
      const totalV = Object.values(bs).reduce((s, q) => s + toInt(q), 0);
      return { ...v, branchStock: bs, stockQty: totalV };
    });

    batch.update(doc(db, 'shops', shop.id, 'products', product.id), {
      variants: updatedVariants,
      totalStock: updatedVariants.reduce((s, v) => s + toInt(v.stockQty), 0),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'shops', shop.id, 'stock_transfers', trKey), {
      fromBranchId: branchId,
      fromBranchName: activeBranch?.name || 'Main Branch',
      toBranchId,
      toBranchName: destBranch?.name || toBranchId,
      productId: product.id,
      productName: product.name,
      sku: variant.sku,
      shade: variant.shade || '',
      volume: variant.volume || '',
      batchNo: variant.batchNo || '',
      expiryDate: variant.expiryDate || '',
      qty,
      note: transferNote.trim(),
      status: 'in_transit',
      dispatchedByName: userProfile.displayName || userProfile.loginId,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    await sendShopNotification({
      shopId: shop.id,
      branchId: toBranchId,
      title: `ဆိုင်ခွဲစတော့ လွှဲပို့ထားသည် (${activeBranch?.name} → ${destBranch?.name})`,
      message: `${product.name} (${variant.shade || variant.volume}) x ${qty} — လက်ခံစစ်ဆေး အတည်ပြုပေးပါ။`,
      type: 'transfer',
      targetRole: 'managers',
      createdByName: userProfile.displayName,
    });

    setTransferModal(null);
    setTransferQty('1');
    setTransferNote('');
    alert('ဆိုင်ခွဲစတော့ လွှဲပို့မှု (In-Transit) မှတ်တမ်းတင်ပြီးပါပြီ။');
  };

  // Inter-Branch Stock Transfer Confirm Receive
  const handleConfirmReceiveTransfer = async (tr) => {
    if (!window.confirm(`${tr.productName} (${tr.qty} ခု) ကို ${tr.toBranchName} စတော့ထဲသို့ လက်ခံထည့်သွင်းမည်လား?`)) return;
    const prod = products.find((p) => p.id === tr.productId);
    if (!prod) {
      alert('ပစ္စည်းကို ရှာမတွေ့ပါ။');
      return;
    }

    const batch = writeBatch(db);
    const updatedVariants = (prod.variants || []).map((v) => {
      if (v.sku !== tr.sku) return v;
      const bs = { ...(v.branchStock || { main: toInt(v.stockQty) }) };
      bs[tr.toBranchId] = toInt(bs[tr.toBranchId] || 0) + toInt(tr.qty);
      const totalV = Object.values(bs).reduce((s, q) => s + toInt(q), 0);
      return { ...v, branchStock: bs, stockQty: totalV };
    });

    batch.update(doc(db, 'shops', shop.id, 'products', prod.id), {
      variants: updatedVariants,
      totalStock: updatedVariants.reduce((s, v) => s + toInt(v.stockQty), 0),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'shops', shop.id, 'stock_transfers', tr.id), {
      status: 'received',
      receivedByName: userProfile.displayName || userProfile.loginId,
      receivedAt: serverTimestamp(),
    });

    await batch.commit();
    await logAuditEvent({
      shopId: shop.id,
      branchId: tr.toBranchId,
      branchName: tr.toBranchName,
      userProfile,
      action: 'BRANCH_TRANSFER_RECEIVED',
      targetCollection: 'stock_transfers',
      targetId: tr.id,
      summary: `Received ${tr.productName} x${tr.qty} from ${tr.fromBranchName}`,
    });
    alert('ဆိုင်ခွဲစတော့ လက်ခံထည့်သွင်းပြီးပါပြီ။');
  };

  // Tester / Free Sample / Damaged / Expired Write-Off
  const handleConfirmWriteOff = (e) => {
    e.preventDefault();
    if (!writeoffModal) return;
    const { product, variant } = writeoffModal;
    const qty = Math.max(1, toInt(woQty));
    const currentAvail = toInt(variant.branchStock?.[branchId] ?? (branchId === 'main' ? variant.stockQty : 0));
    if (qty > currentAvail) {
      alert(`ဤဆိုင်ခွဲတွင် လက်ကျန် (${currentAvail}) သာ ရှိပါသည်။`);
      return;
    }

    requirePinOrRun(`Tester / Write-Off (${qty} ခု) အတည်ပြုရန် PIN ထည့်ပါ`, async () => {
      const woKey = generateIdempotencyKey('WO');
      const costLoss = toInt(product.costPrice) * qty;
      const batch = writeBatch(db);

      const updatedVariants = (product.variants || []).map((v) => {
        if (v.sku !== variant.sku) return v;
        const bs = { ...(v.branchStock || { main: toInt(v.stockQty) }) };
        bs[branchId] = Math.max(0, toInt(bs[branchId] || 0) - qty);
        const totalV = Object.values(bs).reduce((s, q) => s + toInt(q), 0);
        return { ...v, branchStock: bs, stockQty: totalV };
      });

      batch.update(doc(db, 'shops', shop.id, 'products', product.id), {
        variants: updatedVariants,
        totalStock: updatedVariants.reduce((s, v) => s + toInt(v.stockQty), 0),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'shops', shop.id, 'tester_writeoffs', woKey), {
        branchId,
        branchName: activeBranch?.name || 'Main Branch',
        date: getTodayStr(),
        type: woType,
        productId: product.id,
        productName: product.name,
        sku: variant.sku,
        shade: variant.shade || '',
        volume: variant.volume || '',
        qty,
        costLoss,
        reason: woReason.trim(),
        recordedByName: userProfile.displayName || userProfile.loginId,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'shops', shop.id, 'ledger_entries', `${woKey}_L`), {
        date: getTodayStr(),
        branchId,
        branchName: activeBranch?.name || 'Main Branch',
        type: 'writeoff',
        direction: 'out',
        amount: costLoss,
        cogsAmount: 0,
        paymentMethod: 'inventory',
        refId: woKey,
        description: `${woType.toUpperCase()}: ${product.name} x${qty} (${woReason.trim() || '-'})`,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      await logAuditEvent({
        shopId: shop.id,
        branchId,
        branchName: activeBranch?.name,
        userProfile,
        action: 'TESTER_WRITEOFF',
        targetCollection: 'tester_writeoffs',
        targetId: woKey,
        summary: `${woType} ${product.name} x${qty} (Cost: ${formatMMK(costLoss)})`,
      });
      setWriteoffModal(null);
      setWoQty('1');
      setWoReason('');
      alert('Tester / Write-Off မှတ်တမ်းတင်ပြီး စတော့နုတ်ပြီးပါပြီ။');
    });
  };

  const handleSaveStockCount = () => {
    requirePinOrRun(`Manual Stock Count (${activeBranch?.name}) အတည်ပြုရန် PIN ထည့်ပါ`, async () => {
      const diffs = [];
      for (const p of products) {
        let changed = false;
        const nextVariants = (p.variants || []).map((v) => {
          const key = `${p.id}::${v.sku}`;
          if (countInputs[key] === undefined || countInputs[key] === '') return v;
          const actual = Math.max(0, toInt(countInputs[key]));
          const bs = { ...(v.branchStock || { main: toInt(v.stockQty) }) };
          const sys = toInt(bs[branchId] || 0);
          if (actual !== sys) {
            changed = true;
            bs[branchId] = actual;
            diffs.push({ productName: p.name, shade: v.shade, volume: v.volume, systemQty: sys, actualQty: actual, diffQty: actual - sys });
            const totalV = Object.values(bs).reduce((s, q) => s + toInt(q), 0);
            return { ...v, branchStock: bs, stockQty: totalV };
          }
          return v;
        });
        if (changed) {
          await updateDoc(doc(db, 'shops', shop.id, 'products', p.id), {
            variants: nextVariants,
            totalStock: nextVariants.reduce((s, v) => s + toInt(v.stockQty), 0),
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (diffs.length > 0) {
        await addDoc(collection(db, 'shops', shop.id, 'stock_counts'), {
          branchId,
          branchName: activeBranch?.name || 'Main Branch',
          countedByName: userProfile.displayName || userProfile.loginId,
          items: diffs,
          countedAt: serverTimestamp(),
        });
      }
      setCountInputs({});
      setCountModalOpen(false);
      alert(`Stock Count ပြီးစီးပါပြီ (${diffs.length} မျိုး ပြင်ဆင်ခဲ့သည်)။`);
    });
  };

  const handleExportInventory = () => {
    const rows = [];
    for (const p of products) {
      for (const v of p.variants || []) {
        rows.push({
          Branch: isAllBranchesView ? 'All Branches' : activeBranch?.name,
          Product: p.name,
          Category: p.category,
          Brand: p.brand,
          SkinType: p.skinType || '',
          Shade: v.shade || '',
          Volume: v.volume || '',
          BatchNo: v.batchNo || '',
          ExpiryDate: v.expiryDate || '',
          Barcode: v.barcode,
          StockQty: getVariantQty(v),
          ...(canSeeCost ? { CostMMK: toInt(p.costPrice) } : {}),
          RetailMMK: toInt(p.branchRetailPrice?.[branchId] ?? p.retailPrice),
        });
      }
    }
    exportToExcel([{ name: 'Inventory', rows }], `${shop?.shopCode || 'SC'}_Inventory`);
  };

  return (
    <div className="space-y-4 pb-20 lg:pb-4">
      <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-plum-900 text-lg flex items-center gap-2">
            <Layers className="w-5 h-5 text-rosegold-600" />
            စတော့၊ Expiry (FEFO) နှင့် ဆိုင်ခွဲလွှဲပြောင်းမှု
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isAllBranchesView ? 'ဆိုင်ခွဲအားလုံးပေါင်း' : activeBranch?.name} • ပစ္စည်း {products.length} မျိုး
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canEditStock && (
            <>
              <button onClick={openAddModal} className="px-3.5 py-2 rounded-xl bg-plum-900 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-plum-800">
                <Plus className="w-4 h-4" /> ပစ္စည်းအသစ်ထည့်
              </button>
              <button onClick={() => setCountModalOpen(true)} className="px-3.5 py-2 rounded-xl bg-rosegold-100 text-plum-900 text-xs font-semibold flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4" /> Stock Count
              </button>
              <button onClick={handleExportInventory} className="px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4" /> Excel
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setSubTab('stock')} className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${subTab === 'stock' ? 'bg-plum-900 text-white' : 'bg-white border border-ivory-300 text-slate-700'}`}>
          စတော့လက်ကျန် & Expiry
        </button>
        {branches.length > 1 && (
          <button onClick={() => setSubTab('transfers')} className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${subTab === 'transfers' ? 'bg-plum-900 text-white' : 'bg-white border border-ivory-300 text-slate-700'}`}>
            <Truck className="w-3.5 h-3.5" /> ဆိုင်ခွဲလွှဲပြောင်းမှု ({transfers.filter((t) => t.status === 'in_transit').length})
          </button>
        )}
        {customizer.modules?.testerWriteOff !== false && (
          <button onClick={() => setSubTab('writeoff')} className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${subTab === 'writeoff' ? 'bg-plum-900 text-white' : 'bg-white border border-ivory-300 text-slate-700'}`}>
            <FlaskConical className="w-3.5 h-3.5" /> Tester & ပယ်ဖျက်စာရင်း ({writeoffs.length})
          </button>
        )}
      </div>

      {/* SUB-TAB 1: STOCK */}
      {subTab === 'stock' && (
        <>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="အမည်၊ Brand၊ Batch၊ Barcode ရှာပါ..." className="w-full pl-9 pr-3 py-2.5 bg-white border border-ivory-300 rounded-xl" />
            </div>
            <div className="flex gap-1.5 overflow-x-auto">
              {[
                { id: 'all', label: 'အားလုံး' },
                { id: 'low', label: 'Low Stock' },
                { id: 'expiring', label: 'Expiry နီး' },
                { id: 'expired', label: 'ရက်လွန် (EXP)' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilterMode(f.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border ${
                    filterMode === f.id ? 'bg-plum-900 text-white border-plum-900' : 'bg-white text-slate-600 border-ivory-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filtered.map((p) => (
              <div key={p.id} className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-plum-900">{p.name}</h3>
                    <p className="text-xs text-slate-500">{p.brand} • {p.category} {p.skinType ? `• ${p.skinType}` : ''}</p>
                    <div className="flex flex-wrap gap-2 mt-1.5 text-xs">
                      {canSeeCost && <span className="text-slate-500">အရင်း: {formatMMK(p.costPrice)}</span>}
                      <span className="font-bold text-plum-900">လက်လီ: {formatMMK(p.branchRetailPrice?.[branchId] ?? p.retailPrice)}</span>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    {canEditStock && (
                      <button onClick={() => openEditWithPin(p)} className="p-2 rounded-lg bg-ivory-100 text-plum-800 hover:bg-ivory-200"><Edit className="w-4 h-4" /></button>
                    )}
                    {canDeleteStock && (
                      <button onClick={() => deleteWithPin(p)} className="p-2 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"><Trash2 className="w-4 h-4" /></button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-ivory-200 text-slate-500">
                        <th className="py-1.5">Shade / Vol</th>
                        <th className="py-1.5">EXP</th>
                        <th className="py-1.5 text-right">ကျန်</th>
                        <th className="py-1.5 text-right">လုပ်ဆောင်ချက်</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ivory-100">
                      {(p.variants || []).map((v) => {
                        const qty = getVariantQty(v);
                        const exp = getExpiryStatus(v.expiryDate, customizer.expiryAlertDays);
                        return (
                          <tr key={v.sku}>
                            <td className="py-1.5">
                              <span className="font-bold text-plum-900">{v.shade || 'Std'}</span>
                              {v.volume && <span className="text-slate-500">/{v.volume}</span>}
                              {v.batchNo && <span className="block text-[10px] font-mono text-slate-400">B:{v.batchNo}</span>}
                            </td>
                            <td className="py-1.5">
                              {v.expiryDate ? (
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  exp.level === 'expired' ? 'bg-red-100 text-red-700' :
                                  exp.level === 'critical' ? 'bg-amber-100 text-amber-900' :
                                  exp.level === 'warning' ? 'bg-yellow-100 text-yellow-800' : 'text-slate-600'
                                }`}>
                                  {exp.label}
                                </span>
                              ) : '-'}
                            </td>
                            <td className={`py-1.5 text-right font-bold ${qty <= toInt(p.lowStockThreshold || 3) ? 'text-red-600' : 'text-emerald-700'}`}>{qty}</td>
                            <td className="py-1.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  onClick={() => {
                                    setStickerTarget({ productName: p.name, price: p.branchRetailPrice?.[branchId] ?? p.retailPrice, shade: v.shade, volume: v.volume, expiryDate: v.expiryDate, barcode: v.barcode });
                                    setStickerCopies('4');
                                  }}
                                  className="px-1.5 py-1 rounded bg-ivory-200 text-plum-900 text-[10px] font-bold"
                                  title="Barcode Sticker"
                                >
                                  <ScanBarcode className="w-3.5 h-3.5" />
                                </button>
                                {canTransfer && branches.length > 1 && !isAllBranchesView && (
                                  <button
                                    onClick={() => {
                                      const other = branches.find((b) => b.id !== branchId);
                                      setToBranchId(other?.id || '');
                                      setTransferQty('1');
                                      setTransferModal({ product: p, variant: v });
                                    }}
                                    className="px-1.5 py-1 rounded bg-rosegold-100 text-plum-900 text-[10px] font-bold"
                                    title="ဆိုင်ခွဲလွှဲမည်"
                                  >
                                    <Truck className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canTester && customizer.modules?.testerWriteOff !== false && !isAllBranchesView && (
                                  <button
                                    onClick={() => { setWriteoffModal({ product: p, variant: v }); setWoType('tester'); setWoQty('1'); }}
                                    className="px-1.5 py-1 rounded bg-amber-100 text-amber-900 text-[10px] font-bold"
                                    title="Tester / ပယ်ဖျက်"
                                  >
                                    <FlaskConical className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* SUB-TAB 2: INTER-BRANCH TRANSFERS */}
      {subTab === 'transfers' && (
        <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-plum-900 text-sm">ဆိုင်ခွဲအချင်းချင်း စတော့လွှဲပြောင်းမှတ်တမ်း</h3>
          {transfers.length === 0 ? (
            <p className="text-center text-xs text-slate-400 py-8">လွှဲပြောင်းမှတ်တမ်း မရှိသေးပါ။ စတော့ဇယားရှိ ကားပုံခလုတ်မှ လွှဲပို့နိုင်သည်။</p>
          ) : (
            transfers.map((tr) => {
              const canReceiveHere = tr.status === 'in_transit' && canTransfer && (isAllBranchesView || tr.toBranchId === branchId);
              return (
                <div key={tr.id} className="p-3.5 rounded-xl bg-ivory-100 border border-ivory-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-bold text-plum-900">
                      {tr.productName} ({[tr.shade, tr.volume].filter(Boolean).join('/')}) x {tr.qty}
                    </p>
                    <p className="text-slate-600">
                      {tr.fromBranchName} → <strong>{tr.toBranchName}</strong> • ပို့သူ: {tr.dispatchedByName} • {formatDateTime(tr.createdAt)}
                    </p>
                    {tr.note && <p className="text-slate-500">မှတ်ချက်: {tr.note}</p>}
                  </div>
                  <div>
                    {canReceiveHere ? (
                      <button onClick={() => handleConfirmReceiveTransfer(tr)} className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white font-semibold flex items-center gap-1">
                        <CheckCircle className="w-3.5 h-3.5" /> လက်ခံအတည်ပြုမည်
                      </button>
                    ) : (
                      <span className={`px-3 py-1 rounded-full font-bold ${tr.status === 'received' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
                        {tr.status === 'received' ? `လက်ခံပြီး (${tr.receivedByName})` : 'လမ်းခရီး (In-Transit)'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUB-TAB 3: TESTER & WRITE-OFF LOG */}
      {subTab === 'writeoff' && (
        <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-2.5">
          <h3 className="font-bold text-plum-900 text-sm">Tester ဖောက်သုံး / Free Sample / ပျက်စီးရက်လွန် ပယ်ဖျက်စာရင်း</h3>
          {writeoffs.length === 0 ? (
            <p className="text-center text-xs text-slate-400 py-8">မှတ်တမ်း မရှိသေးပါ။</p>
          ) : (
            writeoffs.map((w) => (
              <div key={w.id} className="p-3 rounded-xl bg-ivory-100 border border-ivory-300 text-xs flex flex-wrap justify-between gap-2">
                <div>
                  <span className="px-2 py-0.5 rounded bg-plum-100 text-plum-900 font-bold uppercase text-[10px] mr-2">{w.type}</span>
                  <strong className="text-plum-900">{w.productName}</strong> ({[w.shade, w.volume].filter(Boolean).join('/')}) x {w.qty}
                  <p className="text-slate-500 mt-0.5">{w.date} • {w.branchName} • {w.recordedByName} {w.reason ? `• ${w.reason}` : ''}</p>
                </div>
                {canSeeCost && <span className="font-bold text-red-600">-{formatMMK(w.costLoss)}</span>}
              </div>
            ))
          )}
        </div>
      )}

      {/* Transfer Dispatch Modal */}
      {transferModal && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-plum-900 text-sm">ဆိုင်ခွဲသို့ စတော့လွှဲပို့ရန်</h3>
              <button onClick={() => setTransferModal(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <p className="text-xs text-slate-600">
              <strong>{transferModal.product.name}</strong> ({transferModal.variant.shade}/{transferModal.variant.volume}) • မှ: {activeBranch?.name}
            </p>
            <form onSubmit={handleDispatchTransfer} className="space-y-3 text-xs">
              <select required value={toBranchId} onChange={(e) => setToBranchId(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                {branches.filter((b) => b.id !== branchId).map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <input required type="number" min={1} value={transferQty} onChange={(e) => setTransferQty(e.target.value)} placeholder="လွှဲပို့မည့် အရေအတွက်" className="w-full px-3 py-2 border border-ivory-300 rounded-xl font-bold" />
              <input value={transferNote} onChange={(e) => setTransferNote(e.target.value)} placeholder="မှတ်ချက် (Optional)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold text-sm">လွှဲပို့မည် (Dispatch)</button>
            </form>
          </div>
        </div>
      )}

      {/* Tester / Write-Off Modal */}
      {writeoffModal && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-plum-900 text-sm">Tester / ပယ်ဖျက် မှတ်တမ်းတင်ရန်</h3>
              <button onClick={() => setWriteoffModal(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <p className="text-xs text-slate-600"><strong>{writeoffModal.product.name}</strong> ({writeoffModal.variant.shade}/{writeoffModal.variant.volume})</p>
            <form onSubmit={handleConfirmWriteOff} className="space-y-3 text-xs">
              <select value={woType} onChange={(e) => setWoType(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                <option value="tester">ဆိုင်တွင် Tester ဖောက်သုံးခြင်း</option>
                <option value="sample">ဖောက်သည် Free Sample / Gift ပေးခြင်း</option>
                <option value="damaged">ကွဲရှ / ပျက်စီး ပယ်ဖျက်ခြင်း</option>
                <option value="expired">သက်တမ်းလွန် (Expired) ပယ်ဖျက်ခြင်း</option>
              </select>
              <input required type="number" min={1} value={woQty} onChange={(e) => setWoQty(e.target.value)} placeholder="အရေအတွက်" className="w-full px-3 py-2 border border-ivory-300 rounded-xl font-bold" />
              <input value={woReason} onChange={(e) => setWoReason(e.target.value)} placeholder="အကြောင်းရင်း မှတ်ချက်" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-600 text-white font-semibold text-sm">စတော့နုတ်ပြီး သိမ်းမည်</button>
            </form>
          </div>
        </div>
      )}

      {/* Barcode Sticker Modal */}
      {stickerTarget && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-plum-900 text-sm">Barcode Sticker ထုတ်ရန်</h3>
              <button onClick={() => setStickerTarget(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="bg-ivory-100 border border-ivory-300 rounded-xl p-3 text-center space-y-1">
              <p className="font-bold text-plum-900 text-sm">{stickerTarget.productName}</p>
              <p className="text-xs text-slate-600">{stickerTarget.shade}/{stickerTarget.volume} • {formatMMK(stickerTarget.price)}</p>
              {stickerTarget.expiryDate && <p className="text-[11px] text-amber-800 font-semibold">EXP: {stickerTarget.expiryDate}</p>}
              <p className="font-mono text-xs font-bold text-plum-900">{stickerTarget.barcode}</p>
            </div>
            <input type="number" min={1} max={40} value={stickerCopies} onChange={(e) => setStickerCopies(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl font-bold text-center" />
            <div className="grid grid-cols-1 gap-2 text-xs">
              <button onClick={() => printOrDownloadBarcodeSticker({ shopName: shop?.shopName, ...stickerTarget, copies: stickerCopies, mode: 'rawbt' })} className="py-2.5 rounded-xl bg-plum-900 text-white font-semibold flex items-center justify-center gap-1.5"><Printer className="w-4 h-4" /> Thermal Label (RawBT)</button>
              <button onClick={() => printOrDownloadBarcodeSticker({ shopName: shop?.shopName, ...stickerTarget, copies: stickerCopies, mode: 'print' })} className="py-2.5 rounded-xl bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1.5"><Printer className="w-4 h-4" /> A4 Sticker Sheet ({stickerCopies} ခု)</button>
              <button onClick={() => printOrDownloadBarcodeSticker({ shopName: shop?.shopName, ...stickerTarget, mode: 'download' })} className="py-2.5 rounded-xl bg-ivory-200 text-plum-900 font-semibold flex items-center justify-center gap-1.5"><Download className="w-4 h-4" /> PNG ဒေါင်းလုဒ် / Share</button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-3 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 shadow-2xl my-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-ivory-200">
              <h3 className="font-bold text-plum-900">{editingProd ? 'ပစ္စည်း ပြင်ဆင်ရန်' : 'အလှကုန် ပစ္စည်းအသစ် ထည့်ရန်'}</h3>
              <button onClick={() => setModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ပစ္စည်းအမည် *</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="ဥပမာ - COSRX Advanced Snail 96 Mucin Essence" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                    {(customizer.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
                    <option value="__CUSTOM__">+ Custom Category</option>
                  </select>
                  {category === '__CUSTOM__' && <input value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} placeholder="Category အမည်သစ်..." className="mt-1.5 w-full px-3 py-1.5 border rounded-lg text-sm" />}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Brand</label>
                  <select value={brand} onChange={(e) => setBrand(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                    {(customizer.brands || []).map((b) => <option key={b} value={b}>{b}</option>)}
                    <option value="__CUSTOM__">+ Custom Brand</option>
                  </select>
                  {brand === '__CUSTOM__' && <input value={customBrand} onChange={(e) => setCustomBrand(e.target.value)} placeholder="Brand အမည်သစ်..." className="mt-1.5 w-full px-3 py-1.5 border rounded-lg text-sm" />}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">အသားအရေ (Skin Type)</label>
                  <select value={skinType} onChange={(e) => setSkinType(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                    {(customizer.skinTypes || []).map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">အရင်း (Ks) *</label>
                  <input required type="number" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">လက်လီ (Ks) *</label>
                  <input required type="number" value={retailPrice} onChange={(e) => setRetailPrice(e.target.value)} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">ဆိုင်ခွဲဈေး (Optional)</label>
                  <input type="number" value={branchPriceOverride} onChange={(e) => setBranchPriceOverride(e.target.value)} placeholder="မူလအတိုင်း" className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">လက်ကား (Ks)</label>
                  <input type="number" value={wholesalePrice} onChange={(e) => setWholesalePrice(e.target.value)} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Low Alert</label>
                  <input type="number" min={1} value={lowStockThreshold} onChange={(e) => setLowStockThreshold(e.target.value)} className="w-full px-2.5 py-2 border border-ivory-300 rounded-xl" />
                </div>
              </div>

              {/* Cosmetics Variant Matrix: Shade, Volume, Batch, Expiry, Barcode, Branch Stock */}
              <div className="bg-ivory-100 border border-ivory-300 rounded-xl p-3 space-y-3">
                <p className="text-xs font-bold text-plum-900">Shade / Volume / Batch / Expiry & ({activeBranch?.name}) လက်ကျန်</p>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  <select value={newShade} onChange={(e) => setNewShade(e.target.value)} className="px-2 py-1.5 border rounded-lg bg-white text-xs">
                    {(customizer.shades || []).map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <select value={newVolume} onChange={(e) => setNewVolume(e.target.value)} className="px-2 py-1.5 border rounded-lg bg-white text-xs">
                    {(customizer.volumes || []).map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                  <input value={newBatchNo} onChange={(e) => setNewBatchNo(e.target.value)} placeholder="Batch No." className="px-2 py-1.5 border rounded-lg bg-white text-xs" />
                  <input type="date" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} className="px-2 py-1.5 border rounded-lg bg-white text-xs" />
                  <input type="number" min={0} value={newQty} onChange={(e) => setNewQty(e.target.value)} placeholder="Qty" className="px-2 py-1.5 border rounded-lg bg-white text-xs" />
                  <button type="button" onClick={addVariantRow} className="px-2.5 py-1.5 rounded-lg bg-plum-900 text-white text-xs font-semibold">+ ထည့်</button>
                </div>

                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {variants.map((v, i) => (
                    <div key={v.sku + i} className="grid grid-cols-12 gap-1.5 items-center bg-white p-2 rounded-lg border border-ivory-300 text-xs">
                      <input value={v.shade} onChange={(e) => { const n = [...variants]; n[i] = { ...n[i], shade: e.target.value }; setVariants(n); }} placeholder="Shade" className="col-span-2 px-1.5 py-1 border rounded font-semibold" />
                      <input value={v.volume} onChange={(e) => { const n = [...variants]; n[i] = { ...n[i], volume: e.target.value }; setVariants(n); }} placeholder="Vol" className="col-span-2 px-1.5 py-1 border rounded" />
                      <input type="date" value={v.expiryDate || ''} onChange={(e) => { const n = [...variants]; n[i] = { ...n[i], expiryDate: e.target.value }; setVariants(n); }} className="col-span-3 px-1 py-1 border rounded text-[11px]" />
                      <input value={v.barcode} onChange={(e) => { const n = [...variants]; n[i] = { ...n[i], barcode: e.target.value }; setVariants(n); }} className="col-span-2 px-1 py-1 border rounded font-mono text-[10px]" />
                      <input
                        type="number"
                        min={0}
                        value={toInt(v.branchStock?.[branchId] ?? 0)}
                        onChange={(e) => {
                          const n = [...variants];
                          n[i] = { ...n[i], branchStock: { ...(n[i].branchStock || {}), [branchId]: toInt(e.target.value) } };
                          setVariants(n);
                        }}
                        className="col-span-2 px-1.5 py-1 border rounded text-right font-bold"
                      />
                      <button type="button" onClick={() => setVariants(variants.filter((_, idx) => idx !== i))} className="col-span-1 text-red-500 flex justify-center"><X className="w-4 h-4" /></button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="flex-1 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm">ပိတ်မည်</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-xl bg-plum-900 text-white font-semibold text-sm">{saving ? 'သိမ်းနေသည်...' : 'သိမ်းဆည်းမည်'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Stock Count Modal */}
      {countModalOpen && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-ivory-200">
              <h3 className="font-bold text-plum-900">Manual Stock Count ({activeBranch?.name})</h3>
              <button onClick={() => setCountModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="overflow-y-auto flex-1 space-y-2 mt-3">
              {products.map((p) =>
                (p.variants || []).map((v) => {
                  const key = `${p.id}::${v.sku}`;
                  const sysQty = toInt(v.branchStock?.[branchId] ?? (branchId === 'main' ? v.stockQty : 0));
                  return (
                    <div key={key} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-ivory-100 border border-ivory-300 text-xs">
                      <div>
                        <p className="font-bold text-plum-900">{p.name}</p>
                        <p className="text-slate-500">{v.shade}/{v.volume} • စနစ်လက်ကျန်: <strong>{sysQty}</strong></p>
                      </div>
                      <input type="number" min={0} placeholder={String(sysQty)} value={countInputs[key] ?? ''} onChange={(e) => setCountInputs((prev) => ({ ...prev, [key]: e.target.value }))} className="w-24 px-2.5 py-1.5 border border-ivory-300 rounded-lg text-right font-bold bg-white" />
                    </div>
                  );
                })
              )}
            </div>
            <div className="flex gap-2 pt-3 border-t border-ivory-200 mt-3">
              <button onClick={() => setCountModalOpen(false)} className="flex-1 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold">ပိတ်မည်</button>
              <button onClick={handleSaveStockCount} className="flex-1 py-2.5 rounded-xl bg-plum-900 text-white text-sm font-semibold">စတော့ညှိမည်</button>
            </div>
          </div>
        </div>
      )}

      <PinConfirmModal
        open={pinModal.open}
        title={pinModal.title}
        expectedPinHash={shop?.securityPinHash}
        pinEnabled={customizer.securityPinEnabled !== false}
        onClose={() => setPinModal({ open: false, title: '', action: null })}
        onConfirm={async () => {
          const fn = pinModal.action;
          setPinModal({ open: false, title: '', action: null });
          if (fn) await fn();
        }}
      />
    </div>
  );
}
