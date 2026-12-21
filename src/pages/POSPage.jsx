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
  Search,
  Camera,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Printer,
  Share2,
  CheckCircle,
  User,
  Tag,
  X,
  PauseCircle,
  PlayCircle,
  ScanBarcode,
  Clock,
  DollarSign,
  PackageCheck,
  AlertTriangle,
} from 'lucide-react';
import { db } from '../firebase/firebase.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import {
  formatDateTime,
  formatMMK,
  generateIdempotencyKey,
  generateInvoiceNo,
  getExpiryStatus,
  getTodayStr,
  toInt,
} from '../utils/formatters.js';
import { printThermalReceipt, shareOrDownloadDigitalSlip } from '../utils/printerUtils.js';
import { useHardwareBarcodeScanner } from '../utils/scannerUtils.js';
import { sendShopNotification } from '../utils/notifications.js';
import BarcodeScannerModal from '../components/BarcodeScannerModal.jsx';

export default function POSPage() {
  const { shop, activeBranch, userProfile, customizer, can, isCashier } = useAuth();
  const [posTab, setPosTab] = useState('sale'); // 'sale' | 'preorder' | 'shift'
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [preOrders, setPreOrders] = useState([]);
  const [shifts, setShifts] = useState([]);

  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('ALL');
  const [cart, setCart] = useState([]);
  const [heldBills, setHeldBills] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sc_held_bills') || '[]'); } catch { return []; }
  });
  const [bundleDiscount, setBundleDiscount] = useState(0);
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Checkout state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const enabledPayMethods = useMemo(
    () => (customizer.paymentMethods || []).filter((m) => m.enabled !== false),
    [customizer.paymentMethods]
  );
  const [pay1Method, setPay1Method] = useState('cash');
  const [pay1Amount, setPay1Amount] = useState('');
  const [useSplit, setUseSplit] = useState(false);
  const [pay2Method, setPay2Method] = useState('kpay');
  const [pay2Amount, setPay2Amount] = useState('');
  const [payRef, setPayRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [txKey, setTxKey] = useState(() => generateIdempotencyKey('SALE'));

  const [lastSale, setLastSale] = useState(null);
  const [toast, setToast] = useState('');

  // Pre-Order Form
  const [poCustName, setPoCustName] = useState('');
  const [poCustPhone, setPoCustPhone] = useState('');
  const [poItemDesc, setPoItemDesc] = useState('');
  const [poTotal, setPoTotal] = useState('');
  const [poDeposit, setPoDeposit] = useState('');
  const [poPayMethod, setPoPayMethod] = useState('kpay');
  const [poEta, setPoEta] = useState('');

  // Shift Cash Drawer Form
  const [openingCash, setOpeningCash] = useState('');
  const [actualClosingCash, setActualClosingCash] = useState('');
  const [shiftNote, setShiftNote] = useState('');

  const branchId = activeBranch?.id || 'main';
  const today = getTodayStr();
  const allowDiscount = isCashier ? true : can('canGiveDiscount');

  useEffect(() => {
    if (!shop?.id) return;
    const u1 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'products'), where('isDeleted', '!=', true)),
      (snap) => setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u2 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'customers'), where('isDeleted', '!=', true)),
      (snap) => setCustomers(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u3 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'pre_orders'), orderBy('createdAt', 'desc')),
      (snap) => setPreOrders(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u4 = onSnapshot(
      query(collection(db, 'shops', shop.id, 'shifts'), orderBy('openedAt', 'desc')),
      (snap) => setShifts(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => { u1(); u2(); u3(); u4(); };
  }, [shop?.id]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const getBranchVariantStock = (v) => toInt(v.branchStock?.[branchId] ?? (branchId === 'main' ? v.stockQty : 0));
  const getProductRetailPrice = (p) => toInt(p.branchRetailPrice?.[branchId] ?? p.retailPrice);

  const matchedCustomer = useMemo(() => {
    const clean = customerPhone.trim();
    if (!clean) return null;
    return customers.find((c) => c.phone === clean) || null;
  }, [customerPhone, customers]);

  const matchedVipConfig = useMemo(() => {
    if (!matchedCustomer) return null;
    return (customizer.vipLevels || []).find((l) => l.id === matchedCustomer.vipLevel) || null;
  }, [matchedCustomer, customizer.vipLevels]);

  const categories = useMemo(() => {
    const set = new Set(['ALL', ...(customizer.categories || [])]);
    products.forEach((p) => { if (p.category) set.add(p.category); });
    return Array.from(set);
  }, [products, customizer.categories]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCat !== 'ALL' && p.category !== selectedCat) return false;
      if (!q) return true;
      const inBasic =
        (p.name || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.skinType || '').toLowerCase().includes(q);
      const inVariant = (p.variants || []).some(
        (v) =>
          (v.shade || '').toLowerCase().includes(q) ||
          (v.volume || '').toLowerCase().includes(q) ||
          (v.batchNo || '').toLowerCase().includes(q) ||
          (v.sku || '').toLowerCase().includes(q) ||
          (v.barcode || '').toLowerCase().includes(q)
      );
      return inBasic || inVariant;
    });
  }, [products, search, selectedCat]);

  const addVariantToCart = (product, variant) => {
    const avail = getBranchVariantStock(variant);
    if (avail <= 0) {
      showToast(`${product.name} (${variant.shade || variant.volume}) ဤဆိုင်ခွဲတွင် စတော့ကုန်နေပါသည်။`);
      return;
    }

    // FEFO / Expired Batch Protection
    if (variant.expiryDate) {
      const exp = getExpiryStatus(variant.expiryDate, customizer.expiryAlertDays);
      if (exp.level === 'expired') {
        const proceed = window.confirm(
          `သတိပေးချက်: "${product.name}" (Batch ${variant.batchNo || '-'}, EXP ${variant.expiryDate}) သည် သက်တမ်းလွန်နေပါသည်။ ရောင်းချခြင်း မပြုရန် အကြံပြုပါသည်။ ဆက်ထည့်မည်လား?`
        );
        if (!proceed) return;
      }
    }

    const retailPrice = getProductRetailPrice(product);
    const defaultUnit = (customizer.units || [])[0] || { id: 'pcs', label: 'Pcs', multiplier: 1 };

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === product.id && i.sku === variant.sku);
      if (idx >= 0) {
        const current = prev[idx];
        const nextQty = current.qty + 1;
        const neededBase = nextQty * toInt(current.unitMultiplier || 1);
        if (neededBase > avail) {
          showToast('ဤဆိုင်ခွဲ လက်ကျန်စတော့ထက် ပိုမထည့်နိုင်ပါ။');
          return prev;
        }
        const useWholesale =
          toInt(product.wholesalePrice) > 0 &&
          toInt(product.wholesaleMinQty) > 0 &&
          neededBase >= toInt(product.wholesaleMinQty);
        const unitPrice = (useWholesale ? toInt(product.wholesalePrice) : retailPrice) * toInt(current.unitMultiplier || 1);
        const updated = [...prev];
        updated[idx] = { ...current, qty: nextQty, unitPrice, priceTier: useWholesale ? 'wholesale' : 'retail' };
        return updated;
      }

      const useWholesale =
        toInt(product.wholesalePrice) > 0 &&
        toInt(product.wholesaleMinQty) > 0 &&
        1 >= toInt(product.wholesaleMinQty);

      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          brand: product.brand || '',
          sku: variant.sku,
          barcode: variant.barcode || '',
          shade: variant.shade || '',
          volume: variant.volume || '',
          batchNo: variant.batchNo || '',
          expiryDate: variant.expiryDate || '',
          maxStock: avail,
          qty: 1,
          unitId: defaultUnit.id,
          unitLabel: defaultUnit.label.split(' ')[0],
          unitMultiplier: toInt(defaultUnit.multiplier || 1),
          costPriceSnapshot: toInt(product.costPrice),
          retailPrice,
          wholesalePrice: toInt(product.wholesalePrice),
          wholesaleMinQty: toInt(product.wholesaleMinQty),
          unitPrice: useWholesale ? toInt(product.wholesalePrice) : retailPrice,
          priceTier: useWholesale ? 'wholesale' : 'retail',
          itemDiscount: 0,
        },
      ];
    });
  };

  const handleBarcodeScanned = (code) => {
    const clean = String(code || '').trim();
    if (!clean) return;
    for (const p of products) {
      // FEFO: prefer matching variant with earliest expiry date that has stock in this branch
      const matches = (p.variants || [])
        .filter((v) => v.barcode === clean || v.sku === clean)
        .sort((a, b) => String(a.expiryDate || '9999-12-31').localeCompare(String(b.expiryDate || '9999-12-31')));
      const chosen = matches.find((v) => getBranchVariantStock(v) > 0) || matches[0];
      if (chosen) {
        addVariantToCart(p, chosen);
        showToast(`Scan ထည့်ပြီး: ${p.name} (${chosen.shade || chosen.volume || ''})`);
        return;
      }
    }
    showToast(`Barcode "${clean}" ကို စတော့ထဲတွင် ရှာမတွေ့ပါ။`);
  };

  useHardwareBarcodeScanner({
    enabled: posTab === 'sale' && !checkoutOpen && !lastSale,
    speedMs: customizer.hardware?.scannerSpeedMs || 85,
    normalizeMyanmar: customizer.hardware?.scannerAutoNormalizeMyanmar !== false,
    onScan: handleBarcodeScanned,
  });

  const changeCartItemUnit = (idx, unitId) => {
    const unitObj = (customizer.units || []).find((u) => u.id === unitId);
    if (!unitObj) return;
    setCart((prev) => {
      const item = prev[idx];
      if (!item) return prev;
      const mult = Math.max(1, toInt(unitObj.multiplier || 1));
      if (item.qty * mult > item.maxStock) {
        showToast(`လက်ကျန် (${item.maxStock}) မလုံလောက်ပါ။`);
        return prev;
      }
      const totalBase = item.qty * mult;
      const useWholesale = item.wholesalePrice > 0 && item.wholesaleMinQty > 0 && totalBase >= item.wholesaleMinQty;
      const baseUnitPrice = useWholesale ? item.wholesalePrice : item.retailPrice;
      const next = [...prev];
      next[idx] = {
        ...item,
        unitId: unitObj.id,
        unitLabel: unitObj.label.split(' ')[0],
        unitMultiplier: mult,
        unitPrice: baseUnitPrice * mult,
        priceTier: useWholesale ? 'wholesale' : 'retail',
      };
      return next;
    });
  };

  const updateCartQty = (idx, delta) => {
    setCart((prev) => {
      const item = prev[idx];
      if (!item) return prev;
      const nextQty = item.qty + delta;
      if (nextQty <= 0) return prev.filter((_, i) => i !== idx);
      const mult = Math.max(1, toInt(item.unitMultiplier || 1));
      if (nextQty * mult > item.maxStock) {
        showToast('လက်ကျန်စတော့ မလုံလောက်ပါ။');
        return prev;
      }
      const totalBase = nextQty * mult;
      const useWholesale = item.wholesalePrice > 0 && item.wholesaleMinQty > 0 && totalBase >= item.wholesaleMinQty;
      const baseUnitPrice = useWholesale ? item.wholesalePrice : item.retailPrice;
      const updated = [...prev];
      updated[idx] = {
        ...item,
        qty: nextQty,
        unitPrice: baseUnitPrice * mult,
        priceTier: useWholesale ? 'wholesale' : 'retail',
      };
      return updated;
    });
  };

  const updateItemDiscount = (idx, disc) => {
    if (!allowDiscount) return;
    setCart((prev) => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], itemDiscount: Math.max(0, toInt(disc)) };
      return updated;
    });
  };

  const handleHoldBill = () => {
    if (cart.length === 0) return;
    const entry = {
      id: Date.now(),
      branchId,
      label: customerName.trim() || customerPhone.trim() || `Bill #${heldBills.length + 1}`,
      cart,
      bundleDiscount,
      customerPhone,
      customerName,
    };
    const next = [entry, ...heldBills].slice(0, 10);
    setHeldBills(next);
    localStorage.setItem('sc_held_bills', JSON.stringify(next));
    setCart([]);
    setBundleDiscount(0);
    setCustomerPhone('');
    setCustomerName('');
    showToast(`"${entry.label}" ကို ခဏသိမ်းထားပြီးပါပြီ။`);
  };

  const handleResumeBill = (bill) => {
    setCart(bill.cart || []);
    setBundleDiscount(bill.bundleDiscount || 0);
    setCustomerPhone(bill.customerPhone || '');
    setCustomerName(bill.customerName || '');
    const next = heldBills.filter((b) => b.id !== bill.id);
    setHeldBills(next);
    localStorage.setItem('sc_held_bills', JSON.stringify(next));
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemDiscountTotal = 0;
    let totalCost = 0;
    for (const item of cart) {
      const gross = toInt(item.unitPrice) * toInt(item.qty);
      const disc = Math.min(gross, toInt(item.itemDiscount));
      subtotal += gross;
      itemDiscountTotal += disc;
      totalCost += toInt(item.costPriceSnapshot) * toInt(item.qty) * Math.max(1, toInt(item.unitMultiplier || 1));
    }
    const afterItem = Math.max(0, subtotal - itemDiscountTotal);
    const vipPercent = Number(matchedVipConfig?.discountPercent || 0);
    const vipDiscount = vipPercent > 0 ? Math.round((afterItem * vipPercent) / 100) : 0;
    const safeBundle = Math.min(Math.max(0, afterItem - vipDiscount), Math.max(0, toInt(bundleDiscount)));
    const grandTotal = Math.max(0, afterItem - vipDiscount - safeBundle);
    return { subtotal, itemDiscountTotal, vipDiscount, bundleDiscount: safeBundle, grandTotal, totalCost };
  }, [cart, bundleDiscount, matchedVipConfig]);

  const openCheckout = () => {
    if (cart.length === 0) return;
    setPay1Method(enabledPayMethods[0]?.id || 'cash');
    setPay1Amount(String(totals.grandTotal));
    setUseSplit(false);
    setPay2Method(enabledPayMethods[1]?.id || 'kpay');
    setPay2Amount('');
    setPayRef('');
    setTxKey(generateIdempotencyKey('SALE'));
    setCheckoutOpen(true);
  };

  const handleConfirmSale = async (e) => {
    e.preventDefault();
    if (submitting || cart.length === 0) return;
    const p1 = toInt(pay1Amount);
    const p2 = useSplit ? toInt(pay2Amount) : 0;
    if (p1 + p2 < totals.grandTotal) {
      alert(`ငွေပေးချေမှု စုစုပေါင်း (${formatMMK(p1 + p2)}) သည် ကျသင့်ငွေ (${formatMMK(totals.grandTotal)}) ထက် နည်းနေပါသည်။`);
      return;
    }

    setSubmitting(true);
    try {
      const invoiceNo = generateInvoiceNo(shop.shopCode, activeBranch?.code || 'M');
      const batch = writeBatch(db);
      const payments = [{ method: pay1Method, amount: p1, refNo: payRef.trim() }];
      if (useSplit && p2 > 0) {
        payments.push({ method: pay2Method, amount: Math.max(0, totals.grandTotal - p1), refNo: payRef.trim() });
      }

      const saleItems = cart.map((i) => ({
        productId: i.productId,
        name: i.name,
        sku: i.sku,
        shade: i.shade,
        volume: i.volume,
        batchNo: i.batchNo,
        expiryDate: i.expiryDate,
        qty: i.qty,
        unitLabel: i.unitLabel,
        unitMultiplier: i.unitMultiplier || 1,
        baseQtyDeducted: i.qty * Math.max(1, toInt(i.unitMultiplier || 1)),
        costPriceSnapshot: i.costPriceSnapshot,
        unitPrice: i.unitPrice,
        priceTier: i.priceTier,
        itemDiscount: i.itemDiscount,
        lineTotal: Math.max(0, i.unitPrice * i.qty - i.itemDiscount),
      }));

      const lowStockAlerts = [];
      const groupedByProduct = {};
      for (const item of saleItems) {
        if (!groupedByProduct[item.productId]) groupedByProduct[item.productId] = [];
        groupedByProduct[item.productId].push(item);
      }

      for (const [productId, soldItems] of Object.entries(groupedByProduct)) {
        const prod = products.find((p) => p.id === productId);
        if (!prod) continue;
        const threshold = toInt(prod.lowStockThreshold || customizer.defaultLowStockThreshold || 3);
        const updatedVariants = (prod.variants || []).map((v) => {
          const sold = soldItems.find((s) => s.sku === v.sku);
          if (!sold) return v;
          const prevBranchStock = { ...(v.branchStock || {}) };
          if (prevBranchStock.main === undefined && v.stockQty !== undefined) {
            prevBranchStock.main = toInt(v.stockQty);
          }
          const curQty = toInt(prevBranchStock[branchId] || 0);
          const nextQty = Math.max(0, curQty - toInt(sold.baseQtyDeducted));
          prevBranchStock[branchId] = nextQty;
          if (nextQty <= threshold) {
            lowStockAlerts.push(`${prod.name} (${v.shade || v.volume || ''}) — ${nextQty} သာကျန်`);
          }
          const totalVariantQty = Object.values(prevBranchStock).reduce((s, q) => s + toInt(q), 0);
          return { ...v, branchStock: prevBranchStock, stockQty: totalVariantQty };
        });
        const newTotalStock = updatedVariants.reduce((sum, v) => sum + toInt(v.stockQty), 0);
        batch.update(doc(db, 'shops', shop.id, 'products', productId), {
          variants: updatedVariants,
          totalStock: newTotalStock,
          updatedAt: serverTimestamp(),
        });
      }

      let customerId = matchedCustomer?.id || null;
      const cleanPhone = customerPhone.trim();
      const finalCustName = customerName.trim() || matchedCustomer?.name || '';
      if (cleanPhone) {
        const prevSpent = matchedCustomer ? toInt(matchedCustomer.totalSpent) : 0;
        const prevVisits = matchedCustomer ? toInt(matchedCustomer.visitCount) : 0;
        const nextSpent = prevSpent + totals.grandTotal;
        let vipLevel = (customizer.vipLevels || [])[0]?.id || 'Regular';
        for (const lvl of customizer.vipLevels || []) {
          if (nextSpent >= toInt(lvl.minSpent)) vipLevel = lvl.id;
        }
        const custRef = customerId
          ? doc(db, 'shops', shop.id, 'customers', customerId)
          : doc(collection(db, 'shops', shop.id, 'customers'));
        customerId = custRef.id;
        batch.set(
          custRef,
          {
            name: finalCustName || 'Customer',
            phone: cleanPhone,
            vipLevel,
            totalSpent: nextSpent,
            visitCount: prevVisits + 1,
            skinType: matchedCustomer?.skinType || '',
            allergies: matchedCustomer?.allergies || '',
            favoriteShades: matchedCustomer?.favoriteShades || '',
            notes: matchedCustomer?.notes || '',
            lastBranchId: branchId,
            lastPurchaseAt: serverTimestamp(),
            isDeleted: false,
          },
          { merge: true }
        );
      }

      const salePayload = {
        invoiceNo,
        branchId,
        branchName: activeBranch?.name || 'Main Branch',
        items: saleItems,
        subtotal: totals.subtotal,
        itemDiscountTotal: totals.itemDiscountTotal,
        vipDiscount: totals.vipDiscount,
        bundleDiscount: totals.bundleDiscount,
        grandTotal: totals.grandTotal,
        totalCost: totals.totalCost,
        payments,
        customerId,
        customerName: finalCustName,
        customerPhone: cleanPhone,
        cashierUid: userProfile.linkedStaffUid || userProfile.uid,
        cashierName: userProfile.displayName || userProfile.loginId,
        status: 'completed',
        isDeleted: false,
        saleDate: today,
        createdAt: serverTimestamp(),
      };
      batch.set(doc(db, 'shops', shop.id, 'sales', txKey), salePayload);

      const ledgerLegs = useSplit
        ? [
            { method: pay1Method, amount: p1 },
            { method: pay2Method, amount: Math.max(0, totals.grandTotal - p1) },
          ]
        : [{ method: pay1Method, amount: totals.grandTotal }];

      ledgerLegs.forEach((p, idx) => {
        batch.set(doc(db, 'shops', shop.id, 'ledger_entries', `${txKey}_L${idx}`), {
          date: today,
          branchId,
          branchName: activeBranch?.name || 'Main Branch',
          type: 'sale',
          direction: 'in',
          amount: toInt(p.amount),
          cogsAmount: idx === 0 ? totals.totalCost : 0,
          paymentMethod: p.method,
          refId: txKey,
          description: `POS Sale ${invoiceNo} (${activeBranch?.code || 'M'})`,
          createdAt: serverTimestamp(),
        });
      });

      await batch.commit();

      if (lowStockAlerts.length > 0) {
        sendShopNotification({
          shopId: shop.id,
          branchId,
          title: `စတော့နည်းနေပါပြီ (${activeBranch?.name})`,
          message: lowStockAlerts.slice(0, 3).join(', '),
          type: 'stock',
          targetRole: 'managers',
          createdByName: userProfile.displayName || 'POS',
        });
      }

      setLastSale({ id: txKey, ...salePayload, createdAt: new Date() });
      setCart([]);
      setBundleDiscount(0);
      setCustomerPhone('');
      setCustomerName('');
      setCheckoutOpen(false);
    } catch (err) {
      console.error('Sale error:', err);
      alert(err?.message || 'အရောင်းသိမ်းဆည်းရာတွင် အမှားဖြစ်ပွားပါသည်။');
    } finally {
      setSubmitting(false);
    }
  };

  // Pre-Order Creation (with Deposit -> Ledger)
  const handleCreatePreOrder = async (e) => {
    e.preventDefault();
    const totalAmt = toInt(poTotal);
    const depAmt = toInt(poDeposit);
    if (depAmt > totalAmt) {
      alert('စရံငွေသည် စုစုပေါင်းတန်ဖိုးထက် မများနိုင်ပါ။');
      return;
    }
    const poKey = generateIdempotencyKey('PO');
    const batch = writeBatch(db);
    batch.set(doc(db, 'shops', shop.id, 'pre_orders', poKey), {
      branchId,
      branchName: activeBranch?.name || 'Main Branch',
      customerName: poCustName.trim(),
      customerPhone: poCustPhone.trim(),
      itemDescription: poItemDesc.trim(),
      totalAmount: totalAmt,
      depositAmount: depAmt,
      balanceAmount: Math.max(0, totalAmt - depAmt),
      depositMethod: poPayMethod,
      expectedDate: poEta,
      status: 'pending',
      createdByName: userProfile.displayName || userProfile.loginId,
      createdAt: serverTimestamp(),
    });
    if (depAmt > 0) {
      batch.set(doc(db, 'shops', shop.id, 'ledger_entries', `${poKey}_DEP`), {
        date: today,
        branchId,
        branchName: activeBranch?.name || 'Main Branch',
        type: 'preorder_deposit',
        direction: 'in',
        amount: depAmt,
        cogsAmount: 0,
        paymentMethod: poPayMethod,
        refId: poKey,
        description: `Pre-Order Deposit: ${poCustName.trim()} (${poItemDesc.trim()})`,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    setPoCustName('');
    setPoCustPhone('');
    setPoItemDesc('');
    setPoTotal('');
    setPoDeposit('');
    setPoEta('');
    showToast('Pre-Order စရံမှတ်တမ်း သိမ်းဆည်းပြီးပါပြီ။');
  };

  const handleSettlePreOrder = async (po) => {
    if (!window.confirm(`${po.customerName} ၏ ကျန်ငွေ (${formatMMK(po.balanceAmount)}) ရှင်းပြီး ပစ္စည်းအပ်မည်လား?`)) return;
    const method = window.prompt('ကျန်ငွေပေးချေနည်း (cash / kpay / wave / bank):', 'cash') || 'cash';
    const batch = writeBatch(db);
    batch.update(doc(db, 'shops', shop.id, 'pre_orders', po.id), {
      status: 'completed',
      balancePaidMethod: method,
      completedAt: serverTimestamp(),
    });
    if (toInt(po.balanceAmount) > 0) {
      batch.set(doc(db, 'shops', shop.id, 'ledger_entries', `${po.id}_BAL`), {
        date: today,
        branchId: po.branchId || branchId,
        branchName: po.branchName || activeBranch?.name || 'Main Branch',
        type: 'sale',
        direction: 'in',
        amount: toInt(po.balanceAmount),
        cogsAmount: 0,
        paymentMethod: method,
        refId: po.id,
        description: `Pre-Order Balance Settled: ${po.customerName}`,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    showToast('Pre-Order ကျန်ငွေရှင်းပြီး ပစ္စည်းအပ်မှတ်တမ်း ပြီးစီးပါပြီ။');
  };

  // Shift Cash Drawer Open / Close
  const openShiftForBranch = useMemo(
    () => shifts.find((s) => s.branchId === branchId && s.status === 'open') || null,
    [shifts, branchId]
  );

  const handleOpenShift = async (e) => {
    e.preventDefault();
    if (openShiftForBranch) return;
    await addDoc(collection(db, 'shops', shop.id, 'shifts'), {
      branchId,
      branchName: activeBranch?.name || 'Main Branch',
      date: today,
      openedByUid: userProfile.uid,
      openedByName: userProfile.displayName || userProfile.loginId,
      openingCash: toInt(openingCash),
      status: 'open',
      openedAt: serverTimestamp(),
    });
    setOpeningCash('');
    showToast(`${activeBranch?.name} အဆိုင်းဖွင့်ပြီးပါပြီ။`);
  };

  const handleCloseShift = async (e) => {
    e.preventDefault();
    if (!openShiftForBranch) return;
    const actual = toInt(actualClosingCash);
    const expected = toInt(openShiftForBranch.openingCash);
    const diff = actual - expected;
    await updateDoc(doc(db, 'shops', shop.id, 'shifts', openShiftForBranch.id), {
      closingActualCash: actual,
      cashVarianceNote: shiftNote.trim(),
      differenceFromOpening: diff,
      closedByUid: userProfile.uid,
      closedByName: userProfile.displayName || userProfile.loginId,
      status: 'closed',
      closedAt: serverTimestamp(),
    });
    await sendShopNotification({
      shopId: shop.id,
      branchId,
      title: `အဆိုင်းပိတ် ငွေကိုက်စာရင်း (${activeBranch?.name})`,
      message: `${userProfile.displayName} မှ အဆိုင်းပိတ်သည် — အဖွင့် ${formatMMK(expected)}၊ လက်ရှိငွေသား ${formatMMK(actual)}`,
      type: 'shift',
      targetRole: 'managers',
      createdByName: userProfile.displayName,
    });
    setActualClosingCash('');
    setShiftNote('');
    showToast('အဆိုင်းပိတ် ငွေကိုက်စာရင်း သိမ်းဆည်းပြီးပါပြီ။');
  };

  const branchHeldBills = heldBills.filter((b) => !b.branchId || b.branchId === branchId);

  return (
    <div className="space-y-3 pb-20 lg:pb-4">
      {toast && (
        <div className="fixed top-16 right-4 z-50 bg-plum-900 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold border border-rosegold-400/40">
          {toast}
        </div>
      )}

      {/* POS Sub-Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded-2xl border border-ivory-300 shadow-sm">
        <div className="flex gap-1.5">
          <button onClick={() => setPosTab('sale')} className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${posTab === 'sale' ? 'bg-plum-900 text-white' : 'bg-ivory-100 text-slate-700'}`}>
            <ShoppingBag className="w-3.5 h-3.5" /> POS အရောင်း ({activeBranch?.name})
          </button>
          {customizer.modules?.preOrder !== false && (
            <button onClick={() => setPosTab('preorder')} className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${posTab === 'preorder' ? 'bg-plum-900 text-white' : 'bg-ivory-100 text-slate-700'}`}>
              <PackageCheck className="w-3.5 h-3.5" /> Pre-Order ({preOrders.filter((p) => p.status === 'pending' && p.branchId === branchId).length})
            </button>
          )}
          {customizer.modules?.shiftCashDrawer !== false && (
            <button onClick={() => setPosTab('shift')} className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${posTab === 'shift' ? 'bg-plum-900 text-white' : 'bg-ivory-100 text-slate-700'}`}>
              <DollarSign className="w-3.5 h-3.5" /> အဆိုင်းဖွင့်/ပိတ် {openShiftForBranch ? '(Open)' : ''}
            </button>
          )}
        </div>
        <span className="text-[11px] text-emerald-700 flex items-center gap-1 font-medium px-2">
          <ScanBarcode className="w-3.5 h-3.5" /> Hardware Scanner Ready
        </span>
      </div>

      {/* TAB A: MAIN POS SALE */}
      {posTab === 'sale' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 xl:col-span-8 space-y-3">
            <div className="bg-white p-3 rounded-2xl border border-ivory-300 shadow-sm flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
                <input
                  data-barcode-input="true"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && search.trim()) {
                      handleBarcodeScanned(search.trim());
                      setSearch('');
                    }
                  }}
                  placeholder="ပစ္စည်းအမည်၊ Brand၊ Shade၊ Batch၊ Barcode ရှာ/Scan ဖတ်ပါ..."
                  className="w-full pl-9 pr-3 py-2.5 bg-ivory-100 border border-ivory-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rosegold-500"
                />
              </div>
              <button
                onClick={() => setScannerOpen(true)}
                className="px-3.5 py-2.5 rounded-xl bg-plum-900 text-white font-semibold text-xs sm:text-sm flex items-center gap-1.5 hover:bg-plum-800 shrink-0"
              >
                <Camera className="w-4 h-4 text-rosegold-300" />
                <span>Camera</span>
              </button>
            </div>

            {branchHeldBills.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <span className="text-[11px] font-bold text-rosegold-700 whitespace-nowrap">ခဏသိမ်းထားသောဘောင်ချာ:</span>
                {branchHeldBills.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => handleResumeBill(b)}
                    className="px-3 py-1 rounded-full bg-rosegold-100 text-plum-900 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                  >
                    <PlayCircle className="w-3.5 h-3.5" /> {b.label} ({b.cart?.length || 0})
                  </button>
                ))}
              </div>
            )}

            <div className="flex gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCat(cat)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                    selectedCat === cat ? 'bg-plum-900 text-white' : 'bg-white text-slate-600 border border-ivory-300 hover:bg-ivory-50'
                  }`}
                >
                  {cat === 'ALL' ? 'အားလုံး (All)' : cat}
                </button>
              ))}
            </div>

            {filteredProducts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-ivory-300 p-10 text-center text-slate-500 text-sm">
                ပစ္စည်း မတွေ့ပါ။ စတော့ (Inventory) စာမျက်နှာတွင် အလှကုန်ပစ္စည်းများ ထည့်သွင်းပါ။
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredProducts.map((p) => {
                  const retailP = getProductRetailPrice(p);
                  // FEFO sort variants by expiry date
                  const sortedVariants = [...(p.variants || [])].sort((a, b) =>
                    String(a.expiryDate || '9999-12-31').localeCompare(String(b.expiryDate || '9999-12-31'))
                  );
                  return (
                    <div key={p.id} className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-plum-900 text-sm leading-snug">{p.name}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {p.brand || 'Brand'} • {p.category} {p.skinType ? `• ${p.skinType}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-bold text-plum-900 text-sm">{formatMMK(retailP)}</p>
                          {toInt(p.wholesalePrice) > 0 && (
                            <p className="text-[10px] text-emerald-700 font-medium">
                              လက်ကား ({p.wholesaleMinQty}+): {formatMMK(p.wholesalePrice)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {sortedVariants.map((v) => {
                          const qty = getBranchVariantStock(v);
                          const out = qty <= 0;
                          const exp = v.expiryDate ? getExpiryStatus(v.expiryDate, customizer.expiryAlertDays) : { level: 'none' };
                          return (
                            <button
                              key={v.sku}
                              disabled={out}
                              onClick={() => addVariantToCart(p, v)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition text-left ${
                                out
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                                  : exp.level === 'expired'
                                  ? 'bg-red-50 text-red-700 border-red-300'
                                  : exp.level === 'critical'
                                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                                  : 'bg-ivory-100 text-plum-900 border-ivory-300 hover:bg-plum-900 hover:text-white'
                              }`}
                            >
                              <span className="font-bold">{v.shade || 'Std'}</span>
                              {v.volume && <span className="opacity-80">/{v.volume}</span>}
                              <span className="ml-1 text-[10px] opacity-75">({qty})</span>
                              {exp.level === 'expired' && <span className="ml-1 text-[10px] font-bold">[EXP!]</span>}
                              {exp.level === 'critical' && <span className="ml-1 text-[10px]">[{exp.days}d]</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Cart */}
          <div className="lg:col-span-5 xl:col-span-4">
            <div className="bg-white rounded-2xl border border-ivory-300 shadow-sm p-4 space-y-3.5 lg:sticky lg:top-20">
              <div className="flex items-center justify-between border-b border-ivory-200 pb-3">
                <h2 className="font-bold text-plum-900 flex items-center gap-2 text-sm">
                  <ShoppingBag className="w-4 h-4 text-rosegold-600" />
                  အရောင်းစာရင်း ({cart.reduce((s, i) => s + i.qty, 0)})
                </h2>
                {cart.length > 0 && (
                  <div className="flex items-center gap-2.5">
                    <button onClick={handleHoldBill} className="text-xs text-rosegold-700 font-semibold flex items-center gap-0.5 hover:underline">
                      <PauseCircle className="w-3.5 h-3.5" /> ခဏသိမ်း
                    </button>
                    <button onClick={() => setCart([])} className="text-xs text-red-600 font-semibold hover:underline">
                      ရှင်းမည်
                    </button>
                  </div>
                )}
              </div>

              <div className="bg-ivory-100 border border-ivory-300 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-plum-900 flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-rosegold-600" /> ဖောက်သည် / VIP
                  </span>
                  {matchedCustomer && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rosegold-200 text-plum-900">
                      {matchedCustomer.vipLevel}
                      {matchedVipConfig?.discountPercent > 0 ? ` (-${matchedVipConfig.discountPercent}%)` : ''}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="ဖုန်း 09..." className="px-2.5 py-1.5 text-sm bg-white border border-ivory-300 rounded-lg" />
                  <input value={matchedCustomer ? matchedCustomer.name : customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="အမည်" className="px-2.5 py-1.5 text-sm bg-white border border-ivory-300 rounded-lg" />
                </div>
                {matchedCustomer?.allergies && (
                  <p className="text-[11px] text-red-700 font-medium flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" /> ဓာတ်မတည့်: {matchedCustomer.allergies}
                  </p>
                )}
              </div>

              <div className="max-h-[270px] overflow-y-auto space-y-2 pr-1">
                {cart.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-8">
                    Shade / Volume နှိပ်၍ သို့မဟုတ် Barcode Scan ဖတ်၍ ထည့်ပါ။
                  </p>
                ) : (
                  cart.map((item, idx) => (
                    <div key={`${item.productId}_${item.sku}`} className="p-2.5 rounded-xl bg-ivory-100 border border-ivory-300 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-plum-900">{item.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {[item.shade, item.volume].filter(Boolean).join('/')} • {formatMMK(item.unitPrice)}
                            {item.priceTier === 'wholesale' && <span className="ml-1 text-emerald-700 font-semibold">[လက်ကား]</span>}
                          </p>
                        </div>
                        <button onClick={() => updateCartQty(idx, -item.qty)} className="text-slate-400 hover:text-red-600">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => updateCartQty(idx, -1)} className="w-7 h-7 rounded-lg bg-white border border-ivory-300 flex items-center justify-center"><Minus className="w-3.5 h-3.5" /></button>
                          <span className="w-6 text-center text-sm font-bold">{item.qty}</span>
                          <button onClick={() => updateCartQty(idx, 1)} className="w-7 h-7 rounded-lg bg-white border border-ivory-300 flex items-center justify-center"><Plus className="w-3.5 h-3.5" /></button>
                          <select
                            value={item.unitId}
                            onChange={(e) => changeCartItemUnit(idx, e.target.value)}
                            className="px-1.5 py-1 text-xs bg-white border border-ivory-300 rounded-lg"
                          >
                            {(customizer.units || []).map((u) => (
                              <option key={u.id} value={u.id}>{u.label.split(' ')[0]}</option>
                            ))}
                          </select>
                        </div>
                        {allowDiscount && (
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] text-slate-500">Disc:</span>
                            <input type="number" min={0} value={item.itemDiscount || ''} onChange={(e) => updateItemDiscount(idx, e.target.value)} placeholder="0" className="w-20 px-2 py-1 text-right text-xs bg-white border border-ivory-300 rounded-lg" />
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {allowDiscount && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-ivory-200">
                  <label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5 text-rosegold-600" /> Routine / Set Discount
                  </label>
                  <input type="number" min={0} value={bundleDiscount || ''} onChange={(e) => setBundleDiscount(e.target.value)} placeholder="0 Ks" className="w-28 px-2.5 py-1.5 text-right text-sm border border-ivory-300 rounded-lg" />
                </div>
              )}

              <div className="space-y-1.5 bg-plum-950 text-white rounded-2xl p-4">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Subtotal</span>
                  <span>{formatMMK(totals.subtotal)}</span>
                </div>
                {totals.vipDiscount > 0 && (
                  <div className="flex justify-between text-xs text-rosegold-300">
                    <span>VIP Member Discount</span>
                    <span>-{formatMMK(totals.vipDiscount)}</span>
                  </div>
                )}
                {(totals.itemDiscountTotal + totals.bundleDiscount) > 0 && (
                  <div className="flex justify-between text-xs text-rosegold-300">
                    <span>လျှော့ဈေး</span>
                    <span>-{formatMMK(totals.itemDiscountTotal + totals.bundleDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-lg font-bold pt-1 border-t border-white/15">
                  <span>ကျသင့်ငွေ</span>
                  <span className="text-rosegold-300">{formatMMK(totals.grandTotal)}</span>
                </div>
              </div>

              <button disabled={cart.length === 0} onClick={openCheckout} className="w-full py-3.5 rounded-xl bg-emerald-700 text-white font-bold text-sm hover:bg-emerald-800 disabled:opacity-40">
                ငွေရှင်းမည် (Checkout)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB B: PRE-ORDER & DEPOSIT */}
      {posTab === 'preorder' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onSubmit={handleCreatePreOrder} className="lg:col-span-5 bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-3 h-fit">
            <h3 className="font-bold text-plum-900 text-sm">Pre-Order ကြိုမှာယူမှု & စရံသွင်းရန် ({activeBranch?.name})</h3>
            <div className="grid grid-cols-2 gap-2">
              <input required value={poCustName} onChange={(e) => setPoCustName(e.target.value)} placeholder="ဖောက်သည်အမည် *" className="px-3 py-2 border border-ivory-300 rounded-xl" />
              <input required value={poCustPhone} onChange={(e) => setPoCustPhone(e.target.value)} placeholder="ဖုန်းနံပါတ် *" className="px-3 py-2 border border-ivory-300 rounded-xl" />
            </div>
            <input required value={poItemDesc} onChange={(e) => setPoItemDesc(e.target.value)} placeholder="မှာယူသည့်ပစ္စည်း / Shade / အရေအတွက် *" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
            <div className="grid grid-cols-2 gap-2">
              <input required type="number" min={1} value={poTotal} onChange={(e) => setPoTotal(e.target.value)} placeholder="စုစုပေါင်းတန်ဖိုး (Ks)" className="px-3 py-2 border border-ivory-300 rounded-xl" />
              <input required type="number" min={0} value={poDeposit} onChange={(e) => setPoDeposit(e.target.value)} placeholder="စရံပေးငွေ (Ks)" className="px-3 py-2 border border-ivory-300 rounded-xl" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={poPayMethod} onChange={(e) => setPoPayMethod(e.target.value)} className="px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                {enabledPayMethods.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <input type="date" value={poEta} onChange={(e) => setPoEta(e.target.value)} className="px-3 py-2 border border-ivory-300 rounded-xl" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold text-sm">Pre-Order သိမ်းမည်</button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-2.5">
            <h3 className="font-bold text-plum-900 text-sm">Pre-Order စာရင်း ({preOrders.filter((p) => p.branchId === branchId).length})</h3>
            {preOrders.filter((p) => p.branchId === branchId).map((po) => (
              <div key={po.id} className="p-3 rounded-xl bg-ivory-100 border border-ivory-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <p className="font-bold text-plum-900">{po.customerName} ({po.customerPhone})</p>
                  <p className="text-slate-700">{po.itemDescription}</p>
                  <p className="text-slate-500">
                    စုစုပေါင်း: {formatMMK(po.totalAmount)} • စရံ: <strong className="text-emerald-700">{formatMMK(po.depositAmount)}</strong> • ကျန်ငွေ: <strong className="text-red-600">{formatMMK(po.balanceAmount)}</strong>
                    {po.expectedDate ? ` • ETA: ${po.expectedDate}` : ''}
                  </p>
                </div>
                {po.status === 'pending' ? (
                  <button onClick={() => handleSettlePreOrder(po)} className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white font-semibold whitespace-nowrap">
                    ကျန်ငွေရှင်း & အပ်မည်
                  </button>
                ) : (
                  <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">ပြီးစီးပြီး</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB C: SHIFT CASH DRAWER RECONCILIATION */}
      {posTab === 'shift' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm space-y-4 h-fit">
            <h3 className="font-bold text-plum-900 text-sm flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-rosegold-600" />
              အဆိုင်းအဖွင့်/အပိတ် ငွေကိုက်စစ်ခြင်း ({activeBranch?.name})
            </h3>
            {!openShiftForBranch ? (
              <form onSubmit={handleOpenShift} className="space-y-3">
                <label className="block text-xs font-semibold text-slate-600">အံဆွဲအဖွင့် ငွေသား (Opening Cash — Ks)</label>
                <input required type="number" min={0} value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} placeholder="ဥပမာ - 50000" className="w-full px-3 py-2.5 border border-ivory-300 rounded-xl font-bold" />
                <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-semibold text-sm">အဆိုင်းစဖွင့်မည် (Open Shift)</button>
              </form>
            ) : (
              <form onSubmit={handleCloseShift} className="space-y-3">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                  <p className="font-bold text-emerald-800">လက်ရှိ အဆိုင်းဖွင့်ထားသည်</p>
                  <p>ဖွင့်သူ: {openShiftForBranch.openedByName} • {formatDateTime(openShiftForBranch.openedAt)}</p>
                  <p>အဖွင့်ငွေသား: <strong>{formatMMK(openShiftForBranch.openingCash)}</strong></p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">အဆိုင်းပိတ်ချိန် အံဆွဲထဲရှိ ငွေသားအမှန် (Actual Cash)</label>
                  <input required type="number" min={0} value={actualClosingCash} onChange={(e) => setActualClosingCash(e.target.value)} placeholder="လက်ရှိရေတွက်ရသော ငွေသား..." className="w-full px-3 py-2.5 border border-ivory-300 rounded-xl font-bold" />
                </div>
                <input value={shiftNote} onChange={(e) => setShiftNote(e.target.value)} placeholder="မှတ်ချက် / ပိုလိုအကြောင်းရင်း (Optional)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />
                <button type="submit" className="w-full py-2.5 rounded-xl bg-plum-900 text-white font-semibold text-sm">အဆိုင်းပိတ်မည် (Close Shift)</button>
              </form>
            )}
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm space-y-2.5">
            <h3 className="font-bold text-plum-900 text-sm">အဆိုင်းမှတ်တမ်းများ</h3>
            {shifts.filter((s) => s.branchId === branchId).slice(0, 15).map((s) => (
              <div key={s.id} className="p-3 rounded-xl bg-ivory-100 border border-ivory-300 text-xs flex flex-wrap justify-between gap-2">
                <div>
                  <p className="font-bold text-plum-900">{s.date} • ဖွင့်: {s.openedByName} {s.closedByName ? `• ပိတ်: ${s.closedByName}` : ''}</p>
                  <p className="text-slate-600 mt-0.5">
                    အဖွင့်: {formatMMK(s.openingCash)}
                    {s.status === 'closed' && ` • အပိတ်လက်ရှိငွေသား: ${formatMMK(s.closingActualCash)}`}
                    {s.cashVarianceNote ? ` • ${s.cashVarianceNote}` : ''}
                  </p>
                </div>
                <span className={`px-2.5 py-1 rounded-full h-fit font-bold ${s.status === 'open' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                  {s.status === 'open' ? 'Open' : 'Closed'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Checkout Modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-ivory-200 pb-3">
              <h3 className="font-bold text-plum-900">ငွေပေးချေမှု အတည်ပြုရန်</h3>
              <button onClick={() => setCheckoutOpen(false)} className="p-1 text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="bg-ivory-100 rounded-xl p-3 text-center border border-ivory-300">
              <p className="text-xs text-slate-500">စုစုပေါင်း ကျသင့်ငွေ</p>
              <p className="text-2xl font-extrabold text-plum-900">{formatMMK(totals.grandTotal)}</p>
            </div>
            <form onSubmit={handleConfirmSale} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">ငွေပေးချေနည်း (၁)</label>
                  <select value={pay1Method} onChange={(e) => setPay1Method(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                    {enabledPayMethods.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">ပမာဏ (Ks)</label>
                  <input
                    type="number"
                    required
                    value={pay1Amount}
                    onChange={(e) => {
                      setPay1Amount(e.target.value);
                      if (useSplit) setPay2Amount(String(Math.max(0, totals.grandTotal - toInt(e.target.value))));
                    }}
                    className="w-full px-3 py-2 border border-ivory-300 rounded-xl font-bold"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-plum-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useSplit}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseSplit(checked);
                    if (checked) {
                      const half = Math.floor(totals.grandTotal / 2);
                      setPay1Amount(String(half));
                      setPay2Amount(String(totals.grandTotal - half));
                    } else {
                      setPay1Amount(String(totals.grandTotal));
                      setPay2Amount('');
                    }
                  }}
                />
                Split Payment (Cash + KPay/Bank ၂ မျိုးပေါင်းရှင်းမည်)
              </label>

              {useSplit && (
                <div className="grid grid-cols-2 gap-2 bg-ivory-100 p-2.5 rounded-xl border border-ivory-300">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">ငွေပေးချေနည်း (၂)</label>
                    <select value={pay2Method} onChange={(e) => setPay2Method(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl bg-white">
                      {enabledPayMethods.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">ပမာဏ (Ks)</label>
                    <input type="number" required value={pay2Amount} onChange={(e) => setPay2Amount(e.target.value)} className="w-full px-3 py-2 border border-ivory-300 rounded-xl font-bold bg-white" />
                  </div>
                </div>
              )}

              <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="KPay / Bank Ref No. (Optional)" className="w-full px-3 py-2 border border-ivory-300 rounded-xl" />

              {!useSplit && toInt(pay1Amount) > totals.grandTotal && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex justify-between text-sm font-bold text-emerald-800">
                  <span>ပြန်အမ်းငွေ (Change)</span>
                  <span>{formatMMK(toInt(pay1Amount) - totals.grandTotal)}</span>
                </div>
              )}

              <button type="submit" disabled={submitting} className="w-full py-3 rounded-xl bg-plum-900 text-white font-bold hover:bg-plum-800 disabled:opacity-50">
                {submitting ? 'သိမ်းဆည်းနေသည်...' : 'အရောင်း အတည်ပြုမည်'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Universal Printer & Voucher Modal */}
      {lastSale && (
        <div className="fixed inset-0 z-50 bg-plum-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle className="w-7 h-7" />
            </div>
            <div>
              <h3 className="font-bold text-plum-900 text-lg">အရောင်း အောင်မြင်ပါသည်</h3>
              <p className="text-xs text-slate-500 mt-0.5">ဘောင်ချာ: {lastSale.invoiceNo}</p>
              <p className="text-xl font-extrabold text-emerald-700 mt-1">{formatMMK(lastSale.grandTotal)}</p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button onClick={() => printThermalReceipt({ shop, branch: activeBranch, sale: lastSale, receiptSettings: customizer.receiptSettings, hardware: customizer.hardware, modeOverride: 'rawbt', paperWidthOverride: 58 })} className="py-2.5 px-3 rounded-xl bg-plum-900 text-white font-semibold flex items-center justify-center gap-1.5">
                <Printer className="w-4 h-4" /> 58mm (RawBT)
              </button>
              <button onClick={() => printThermalReceipt({ shop, branch: activeBranch, sale: lastSale, receiptSettings: customizer.receiptSettings, hardware: customizer.hardware, modeOverride: 'rawbt', paperWidthOverride: 80 })} className="py-2.5 px-3 rounded-xl bg-plum-800 text-white font-semibold flex items-center justify-center gap-1.5">
                <Printer className="w-4 h-4" /> 80mm (RawBT)
              </button>
              <button onClick={() => printThermalReceipt({ shop, branch: activeBranch, sale: lastSale, receiptSettings: customizer.receiptSettings, hardware: customizer.hardware, modeOverride: 'browser' })} className="py-2.5 px-3 rounded-xl bg-slate-700 text-white font-semibold flex items-center justify-center gap-1.5">
                <Printer className="w-4 h-4" /> Wi-Fi / A4-A5
              </button>
              <button onClick={() => printThermalReceipt({ shop, branch: activeBranch, sale: lastSale, receiptSettings: customizer.receiptSettings, hardware: customizer.hardware, modeOverride: 'bluetooth' }).catch((e) => alert(e.message))} className="py-2.5 px-3 rounded-xl bg-ivory-200 text-plum-900 font-semibold flex items-center justify-center gap-1.5">
                <Printer className="w-4 h-4" /> Direct BLE
              </button>
              <button onClick={() => printThermalReceipt({ shop, branch: activeBranch, sale: lastSale, receiptSettings: customizer.receiptSettings, hardware: customizer.hardware, modeOverride: 'usb' }).catch((e) => alert(e.message))} className="py-2.5 px-3 rounded-xl bg-ivory-200 text-plum-900 font-semibold flex items-center justify-center gap-1.5">
                <Printer className="w-4 h-4" /> Direct USB
              </button>
              <button onClick={() => shareOrDownloadDigitalSlip({ shop, branch: activeBranch, sale: lastSale, receiptSettings: customizer.receiptSettings })} className="py-2.5 px-3 rounded-xl bg-rosegold-600 text-white font-semibold flex items-center justify-center gap-1.5">
                <Share2 className="w-4 h-4" /> Digital Slip
              </button>
            </div>

            <button onClick={() => setLastSale(null)} className="w-full py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm">
              နောက်တစ်ခု ဆက်ရောင်းမည်
            </button>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        continuous={Boolean(customizer.hardware?.scannerContinuousMode)}
        onScan={handleBarcodeScanned}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}
