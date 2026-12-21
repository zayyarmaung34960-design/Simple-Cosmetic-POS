import React, { useState } from 'react';
import { BookOpen, CheckCircle, Ban, Printer, ScanBarcode, Phone, GitBranch } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { SUPPORT_CONTACT } from '../config/constants.js';

const ROLE_GUIDES = {
  owner: {
    title: 'Shop Owner (ဆိုင်ပိုင်ရှင်) အသုံးပြုနည်း',
    steps: [
      'Login ဝင်ရန်: Shop Code + Owner ID/Password သို့မဟုတ် ချိတ်ဆက်ထားသော Google Account ဖြင့် ဝင်ရောက်ပါ။',
      'ဆိုင်ခွဲများနှင့် လုပ်ပိုင်ခွင့်: Settings → ဆိုင်ခွဲ & လုပ်ပိုင်ခွင့် တွင် ဆိုင်ခွဲအသစ်များဖွင့်ခြင်းနှင့် ဆိုင်ခွဲအလိုက် မန်နေဂျာလုပ်ပိုင်ခွင့် (၁၄) မျိုးကို ဖွင့်/ပိတ် သတ်မှတ်ပါ။',
      'Full Customizer: Settings → Full Customizer တွင် Category, Brand, Shade, Volume, Unit, Payment Method, VIP Discount %, Expiry သတိပေးရက်နှင့် ဘောင်ချာစာသားများကို စိတ်ကြိုက်ပြင်/ထည့်နိုင်သည် (မပြင်ဘဲ မူလအတိုင်းလည်း တန်းသုံးနိုင်သည်)။',
      'စတော့၊ FEFO နှင့် ဆိုင်ခွဲလွှဲ: Inventory တွင် Shade/Volume/Batch/Expiry ထည့်ပြီး Barcode Sticker ထုတ်ကပ်ပါ။ ဆိုင်ခွဲတစ်ခုမှတစ်ခု စတော့လွှဲရာတွင် Dispatch → Receive စနစ်ဖြင့် စစ်ဆေးလက်ခံပါ။',
      'ဝန်ထမ်း Dual Login & လစာ: HR တွင် ဝန်ထမ်းအသစ်ထည့်ချိန် တာဝန်ကျဆိုင်ခွဲနှင့် Gmail ပါထည့်ပေးပါက ID/Password နှင့် Google ၂ မျိုးလုံး ဝင်နိုင်သည်။ လစာရှင်းချိန် ဝန်ထမ်း၏ KPay/Bank ကို Copy ကူးရှင်းပြီး Auto Notification ပို့နိုင်သည်။',
      'Master Ledger & Suppliers: အပေါ်ဘား Branch Switcher မှ ဆိုင်ခွဲအားလုံးပေါင်း သို့မဟုတ် ဆိုင်ခွဲတစ်ခုချင်း၏ အသားတင်အမြတ်၊ Supplier AP/AR နှင့် Excel/PDF ထုတ်ကြည့်ပါ။',
    ],
    canDo: [
      'ဆိုင်ခွဲအားလုံး၏ စတော့၊ ဈေးနှုန်း၊ ဝန်ထမ်းတာဝန်ကျဆိုင်ခွဲ၊ လစာနှင့် လုပ်ပိုင်ခွင့်များ စီမံခွင့်',
      'Full Customizer ဖြင့် စနစ်တစ်ခုလုံးကို စိတ်ကြိုက်ပြင်ဆင်ခြင်း၊ Backup/Restore နှင့် Audit Logs ကြည့်ခွင့်',
    ],
    cannotDo: [
      'Audit Logs မှတ်တမ်းများကို ဖျက်ပစ်ခြင်း သို့မဟုတ် ပြင်ဆင်ခြင်း မပြုလုပ်နိုင်ပါ။',
    ],
  },
  manager: {
    title: 'Area / Branch Manager (မန်နေဂျာ) အသုံးပြုနည်း',
    steps: [
      'Login ဝင်ရန်: Shop Code + ID/Password သို့မဟုတ် Google Account ဖြင့် ဝင်ရောက်ပါ (မိမိတာဝန်ကျ ဆိုင်ခွဲများကိုသာ မြင်ရမည်)။',
      'စတော့လွှဲလက်ခံခြင်း & Expiry စစ်ခြင်း: Inventory → ဆိုင်ခွဲလွှဲပြောင်းမှု တွင် ရောက်လာသောစတော့ကို စစ်ဆေးလက်ခံပြီး Expiry နီးပစ္စည်းများကို ဦးစားပေးရောင်းပါ။',
      'Tester / Write-Off: ဆိုင်တွင် စမ်းပြရန် Tester ဖောက်သုံးခြင်း သို့မဟုတ် ပျက်စီး/ရက်လွန် ပယ်ဖျက်ခြင်းကို Inventory မှတစ်ဆင့် စာရင်းသွင်းပါ။',
      'တက်/ဆင်းနှင့် နေ့စဉ်အရောင်းချုပ်: HR တွင် ဝန်ထမ်းတက်/ဆင်း စိစစ်တင်ပြပြီး Master Ledger အပေါ်ဆုံးမှ တစ်နေ့တာ အရောင်းစာရင်းချုပ်ကို ပိုင်ရှင်ထံ တင်ပြပါ။',
    ],
    canDo: [
      'မိမိတာဝန်ကျ ဆိုင်ခွဲ(များ) အတွင်း ပိုင်ရှင်ခွင့်ပြုထားသော လုပ်ပိုင်ခွင့်များအတိုင်း စီမံခန့်ခွဲခွင့်',
      'POS, Pre-Order, Shift ဖွင့်/ပိတ်, Sealed Return/Exchange နှင့် VIP Skin Profile CRM',
    ],
    cannotDo: [
      'မိမိတာဝန်မကျသော အခြားဆိုင်ခွဲများ၏ စာရင်းကြည့်ခွင့်၊ ဝန်ထမ်းအကောင့်ဖန်တီးခွင့်နှင့် လစာရှင်းတမ်းထုတ်ခွင့် မရှိပါ။',
    ],
  },
  cashier: {
    title: 'Sales / Cashier (အရောင်းဝန်ထမ်း) အသုံးပြုနည်း',
    steps: [
      'ကိုယ်ပိုင် KPay/Bank ဖြည့်ထားရန်: HR → ကိုယ်ပိုင် KPay/Bank တွင် မိမိလစာလက်ခံမည့် အကောင့်များ ဖြည့်ထားပါ။',
      'အလုပ်တက်/ဆင်း & အဆိုင်းဖွင့်: ဆိုင်ရောက်သည်နှင့် HR တွင် Check-In ဝင်ပြီး POS → အဆိုင်းဖွင့်/ပိတ် တွင် Opening Cash ထည့်ပါ။',
      'POS အရောင်း & VIP Skin Alert: Barcode Scan ဖတ်၍ သို့မဟုတ် Shade/Volume နှိပ်၍ အရောင်းထည့်ပါ။ ဖောက်သည်ဖုန်းထည့်လိုက်သည်နှင့် VIP Discount နှင့် ဓာတ်မတည့်မှု (Allergies) ကို အလိုအလျောက် ပြပေးမည်။',
      'ဘောင်ချာထုတ် & အဆိုင်းပိတ်: 58mm/80mm Thermal Printer, Wi-Fi/AirPrint သို့မဟုတ် Viber Digital Slip ထုတ်ပေးပြီး ဆိုင်ပိတ်ချိန် အဆိုင်းပိတ် ငွေကိုက်စစ်ပါ။',
    ],
    canDo: [
      'မိမိဆိုင်ခွဲတွင် POS အရောင်း (Offline ပါရသည်)၊ Hold Bill၊ Pre-Order စရံသွင်း၊ Sealed Return နှင့် VIP CRM',
      'ကိုယ်ပိုင် တက်/ဆင်း၊ ခွင့်တိုင်ခြင်း၊ ကိုယ်ပိုင် KPay/Bank ဖြည့်ခြင်းနှင့် လစာ Notification လက်ခံခြင်း',
    ],
    cannotDo: [
      'ပစ္စည်းအရင်းဈေး ကြည့်ခြင်း၊ စတော့ပြင်/ဖျက်ခြင်းနှင့် ဆိုင်၏ Master Ledger ကြည့်ခြင်း မလုပ်နိုင်ပါ။',
    ],
  },
};

export default function UserGuidePage() {
  const { userProfile, globalConfig } = useAuth();
  const initialRole = userProfile?.role === 'owner' ? 'owner' : userProfile?.role === 'cashier' ? 'cashier' : 'manager';
  const [selectedRole, setSelectedRole] = useState(initialRole);
  const guide = ROLE_GUIDES[selectedRole];

  return (
    <div className="space-y-4 pb-20 lg:pb-4">
      <div className="bg-white rounded-2xl border border-ivory-300 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-plum-900 text-lg flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-rosegold-600" />
            အသုံးပြုနည်း လမ်းညွှန် (User Guide)
          </h2>
          <p className="text-xs text-slate-500">ရာထူးအလိုက် အသုံးပြုနည်း၊ ဆိုင်ခွဲစနစ်၊ Printer နှင့် Barcode Scanner ချိတ်ဆက်နည်း</p>
        </div>

        <div className="flex gap-1.5">
          {[
            { id: 'owner', label: 'ဆိုင်ပိုင်ရှင်' },
            { id: 'manager', label: 'မန်နေဂျာ' },
            { id: 'cashier', label: 'အရောင်းဝန်ထမ်း' },
          ].map((r) => (
            <button
              key={r.id}
              onClick={() => setSelectedRole(r.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                selectedRole === r.id ? 'bg-plum-900 text-white' : 'bg-ivory-100 text-slate-700'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-ivory-300 p-5 shadow-sm space-y-5">
        <h3 className="text-base font-bold text-plum-900 border-b border-ivory-200 pb-2">{guide.title}</h3>

        <ol className="list-decimal pl-5 space-y-2 text-sm text-slate-700 leading-relaxed">
          {guide.steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
            <h4 className="text-xs font-bold text-emerald-800 flex items-center gap-1.5"><CheckCircle className="w-4 h-4" /> ပြုလုပ်နိုင်သော လုပ်ပိုင်ခွင့်များ</h4>
            <ul className="space-y-1.5 text-xs text-emerald-900 list-disc pl-4">
              {guide.canDo.map((c, i) => <li key={i}>{c}</li>)}
            </ul>
          </div>
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-2">
            <h4 className="text-xs font-bold text-red-800 flex items-center gap-1.5"><Ban className="w-4 h-4" /> ကန့်သတ်ထားသော အရာများ</h4>
            <ul className="space-y-1.5 text-xs text-red-900 list-disc pl-4">
              {guide.cannotDo.map((c, i) => <li key={i}>{c}</li>)}
            </ul>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="bg-ivory-100 border border-ivory-300 rounded-xl p-4 space-y-1.5">
            <h4 className="font-bold text-plum-900 flex items-center gap-1.5"><Printer className="w-4 h-4 text-rosegold-600" /> Universal Printer ချိတ်ဆက်နည်း</h4>
            <p>• <strong>Xprinter / Sunmi / Rongta / Hoin / Epson / Star:</strong> Android တွင် <strong>RawBT</strong> ဖြင့် Bluetooth/USB/Wi-Fi Printer ချိတ်ပြီး 58mm/80mm (RawBT) နှိပ်ထုတ်ပါ။</p>
            <p>• <strong>Direct BLE / USB / Cash Drawer:</strong> Settings → Printer & Scanner တွင် ချိန်ညှိပြီး Test Print စမ်းနိုင်သည်။</p>
            <p>• <strong>Wi-Fi / AirPrint / A4-A5:</strong> Wi-Fi / A4-A5 ခလုတ်ကို သုံးပါ။</p>
          </div>

          <div className="bg-ivory-100 border border-ivory-300 rounded-xl p-4 space-y-1.5">
            <h4 className="font-bold text-plum-900 flex items-center gap-1.5"><ScanBarcode className="w-4 h-4 text-rosegold-600" /> Universal Scanner ချိတ်ဆက်နည်း</h4>
            <p>• <strong>USB OTG / Bluetooth / 2.4G Scanner:</strong> Honeywell, Zebra, Netum, Syble, Sunlux မည်သည့် Scanner မဆို Pair/Plug လုပ်ရုံဖြင့် POS တွင် တိုက်ရိုက်ပစ်ဖတ်နိုင်သည်။</p>
            <p>• <strong>မြန်မာကီးဘုတ် Auto-Fix:</strong> မြန်မာကီးဘုတ်ဖွင့်ထားလျှင်လည်း Barcode အမှန်ပြောင်းပေးသည်။</p>
            <p>• <strong>Scanner စမ်းရန်:</strong> Settings → Printer & Scanner တွင် တိုက်ရိုက်စမ်းသပ်နိုင်သည်။</p>
          </div>

          <div className="bg-ivory-100 border border-ivory-300 rounded-xl p-4 space-y-1.5">
            <h4 className="font-bold text-plum-900 flex items-center gap-1.5"><GitBranch className="w-4 h-4 text-rosegold-600" /> ဆိုင်ခွဲစနစ် အသုံးပြုနည်း</h4>
            <p>• အပေါ်ဘားရှိ <strong>Branch Switcher</strong> မှ ဆိုင်ခွဲအားလုံးပေါင်း သို့မဟုတ် သီးသန့်ဆိုင်ခွဲ ပြောင်းကြည့်နိုင်သည်။</p>
            <p>• ဆိုင်ခွဲတစ်ခုမှတစ်ခု စတော့လွှဲပါက လက်ခံဆိုင်ခွဲမှ Confirm Receive နှိပ်မှ စတော့ပေါင်းပေးမည်။</p>
          </div>
        </div>

        <div className="bg-plum-950 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Phone className="w-4 h-4 text-rosegold-300" />
            <span>သက်တမ်းတိုးရန် / နည်းပညာအကူအညီ (Ph / Viber): <strong className="text-rosegold-300">{globalConfig.founderPhone || SUPPORT_CONTACT.phone}</strong></span>
          </div>
          <span className="text-slate-300">Simple Cosmetics POS • Enterprise Multi-Branch</span>
        </div>
      </div>
    </div>
  );
}
