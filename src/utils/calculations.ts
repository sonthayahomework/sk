import {
  ComputedRoomBill,
  ElecBillingType,
  PaymentStatus,
  PriorArrearItem,
  RoomBill,
  WaterBillingType,
} from '../types/dorm';

export function computeRoomBill(room: RoomBill): ComputedRoomBill {
  const elecType = room.elecType || ElecBillingType.PER_UNIT;
  const hasElecAnomaly =
    elecType !== ElecBillingType.FLAT_RATE &&
    room.elecCurr > 0 &&
    room.elecCurr < room.elecPrev;
  const hasWaterAnomaly =
    room.waterType !== WaterBillingType.FLAT_RATE &&
    room.waterCurr > 0 &&
    room.waterCurr < room.waterPrev;

  const elecUnits = Math.max(0, Number((room.elecCurr - room.elecPrev).toFixed(2)));
  const elecTotal =
    elecType === ElecBillingType.FLAT_RATE
      ? Math.round(room.elecRate * 100) / 100
      : Math.round(elecUnits * room.elecRate * 100) / 100;

  const waterUnits = Math.max(0, Number((room.waterCurr - room.waterPrev).toFixed(2)));
  let waterTotal = 0;

  if (room.waterType === WaterBillingType.FLAT_RATE) {
    waterTotal = Math.round(room.waterRate * 100) / 100;
  } else if (room.waterType === WaterBillingType.MINIMUM) {
    const usageCost = waterUnits * room.waterRate;
    const minFee = room.waterMinFee ?? 100;
    waterTotal = Math.round(Math.max(usageCost, minFee) * 100) / 100;
  } else {
    waterTotal = Math.round(waterUnits * room.waterRate * 100) / 100;
  }

  const grandTotal =
    Math.round((room.rent + elecTotal + waterTotal + room.otherFees) * 100) / 100;

  return {
    ...room,
    elecUnits,
    elecTotal,
    waterUnits,
    waterTotal,
    grandTotal,
    hasElecAnomaly,
    hasWaterAnomaly,
    priorArrears: [],
    priorArrearsTotal: 0,
    totalWithArrears: grandTotal,
  };
}

// Compute all room bills and enrich each room with accumulated unpaid bills from earlier months
export function computeAllRoomBillsWithArrears(rooms: RoomBill[]): ComputedRoomBill[] {
  const baseComputed = rooms.map(computeRoomBill);

  // Group by propertyId + roomNumber
  const byRoomKey = new Map<string, ComputedRoomBill[]>();
  baseComputed.forEach((r) => {
    const key = `${r.propertyId}::${r.roomNumber.trim().toLowerCase()}`;
    const list = byRoomKey.get(key) || [];
    list.push(r);
    byRoomKey.set(key, list);
  });

  return baseComputed.map((room) => {
    const key = `${room.propertyId}::${room.roomNumber.trim().toLowerCase()}`;
    const history = byRoomKey.get(key) || [];

    const priorArrears: PriorArrearItem[] = history
      .filter(
        (h) =>
          h.period < room.period && h.paymentStatus !== PaymentStatus.PAID
      )
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((h) => ({
        id: h.id,
        period: h.period,
        grandTotal: h.grandTotal,
        paymentStatus: h.paymentStatus,
      }));

    const priorArrearsTotal =
      Math.round(priorArrears.reduce((sum, item) => sum + item.grandTotal, 0) * 100) / 100;

    return {
      ...room,
      priorArrears,
      priorArrearsTotal,
      totalWithArrears:
        Math.round((room.grandTotal + priorArrearsTotal) * 100) / 100,
    };
  });
}

export function formatBaht(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('th-TH', {
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatThaiPeriod(period: string): string {
  const [yearStr, monthStr] = period.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return period;

  const thaiMonths = [
    'มกราคม',
    'กุมภาพันธ์',
    'มีนาคม',
    'เมษายน',
    'พฤษภาคม',
    'มิถุนายน',
    'กรกฎาคม',
    'สิงหาคม',
    'กันยายน',
    'ตุลาคม',
    'พฤศจิกายน',
    'ธันวาคม',
  ];
  const thaiYear = year + 543;
  return `${thaiMonths[month - 1] ?? monthStr} ${thaiYear}`;
}

export function formatShortThaiPeriod(period: string): string {
  const [yearStr, monthStr] = period.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return period;

  const shortMonths = [
    'ม.ค.',
    'ก.พ.',
    'มี.ค.',
    'เม.ย.',
    'พ.ค.',
    'มิ.ย.',
    'ก.ค.',
    'ส.ค.',
    'ก.ย.',
    'ต.ค.',
    'พ.ย.',
    'ธ.ค.',
  ];
  const thaiYearShort = String(year + 543).slice(-2);
  return `${shortMonths[month - 1] ?? monthStr} ${thaiYearShort}`;
}

export function getNextPeriod(period: string): string {
  const [yearStr, monthStr] = period.split('-');
  let year = Number(yearStr);
  let month = Number(monthStr);
  if (!year || !month) return period;
  month += 1;
  if (month > 12) {
    month = 1;
    year += 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function getPrevPeriod(period: string): string {
  const [yearStr, monthStr] = period.split('-');
  let year = Number(yearStr);
  let month = Number(monthStr);
  if (!year || !month) return period;
  month -= 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function generateReceiptNumber(prefix: string, period: string, roomNumber: string): string {
  const compactPeriod = period.replace('-', '');
  const cleanRoom = roomNumber.replace(/\s+/g, '').toUpperCase();
  return `${prefix}-${compactPeriod}-${cleanRoom}`;
}

// Convert numeric THB amount to official Thai Baht wording (e.g. "สี่พันห้าร้อยบาทถ้วน")
export function bahtText(num: number): string {
  if (!Number.isFinite(num) || num < 0) return 'ศูนย์บาทถ้วน';
  const fixed = num.toFixed(2);
  const [intPart, decPart] = fixed.split('.');

  const digits = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  const units = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];

  const convertGroup = (str: string): string => {
    let result = '';
    const len = str.length;
    for (let i = 0; i < len; i++) {
      const n = Number(str[i]);
      const pos = len - i - 1;
      if (n === 0) continue;
      if (pos === 0 && n === 1 && len > 1) {
        result += 'เอ็ด';
      } else if (pos === 1 && n === 2) {
        result += 'ยี่สิบ';
      } else if (pos === 1 && n === 1) {
        result += 'สิบ';
      } else {
        result += digits[n] + units[pos];
      }
    }
    return result;
  };

  const convertNumber = (str: string): string => {
    if (Number(str) === 0) return 'ศูนย์';
    if (str.length <= 6) return convertGroup(str);
    const left = str.slice(0, str.length - 6);
    const right = str.slice(str.length - 6);
    return convertNumber(left) + 'ล้าน' + (Number(right) > 0 ? convertGroup(right) : '');
  };

  const bahtWord = convertNumber(intPart) + 'บาท';
  if (Number(decPart) === 0) {
    return bahtWord + 'ถ้วน';
  }
  return bahtWord + convertGroup(decPart) + 'สตางค์';
}
