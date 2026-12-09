export enum WaterBillingType {
  PER_UNIT = 'รายหน่วย',
  FLAT_RATE = 'เหมาจ่าย',
  MINIMUM = 'ขั้นต่ำ',
}

export enum ElecBillingType {
  PER_UNIT = 'รายหน่วย',
  FLAT_RATE = 'เหมาจ่าย',
}

export enum PaymentStatus {
  UNPAID = 'ยังไม่ชำระ',
  PAID = 'ชำระแล้ว',
  OVERDUE = 'ค้างชำระ',
}

export enum DepositStatus {
  HELD = 'ถือครองอยู่',
  REFUNDED = 'คืนมัดจำแล้ว',
  DEDUCTED = 'หักค้างชำระ/ซ่อมแซม',
}

export type ReceiptLayoutMode = 'compact-5' | 'compact-4' | 'full';

export interface Property {
  id: string;
  name: string;
  address: string;
  phone: string;
  taxId?: string;
  bankInfo: string;
  receiverName: string;
  defaultElecRate: number;
  defaultElecType?: ElecBillingType;
  defaultWaterRate: number;
  defaultWaterType: WaterBillingType;
  defaultWaterMinFee: number;
  receiptPrefix: string;
}

export interface RoomBill {
  id: string;
  propertyId: string;
  period: string; // YYYY-MM e.g. "2026-11"
  roomNumber: string; // เลขห้อง
  tenantName: string; // ชื่อผู้เช่า
  tenantPhone?: string;
  rent: number; // ค่าเช่าห้อง
  elecPrev: number; // มิเตอร์ไฟยกมา
  elecCurr: number; // มิเตอร์ไฟปัจจุบัน
  elecRate: number; // อัตราค่าไฟ/หน่วย (หรือค่าเหมาจ่ายเมื่อเลือกเหมาจ่าย)
  elecType?: ElecBillingType; // ประเภทค่าไฟ
  waterPrev: number; // มิเตอร์น้ำยกมา
  waterCurr: number; // มิเตอร์น้ำปัจจุบัน
  waterRate: number; // อัตราค่าน้ำ/หน่วย (หรือค่าเหมาจ่ายเมื่อเลือกเหมาจ่าย)
  waterType: WaterBillingType; // ประเภทค่าน้ำ
  waterMinFee?: number; // ยอดขั้นต่ำกรณีเลือกประเภท "ขั้นต่ำ"
  otherFees: number; // ค่าใช้จ่ายอื่น ๆ
  otherFeesNote?: string; // รายละเอียดค่าใช้จ่ายอื่น ๆ
  paymentStatus: PaymentStatus;
  paidAt?: string;
  paymentMethod?: string;
  receiptNumber: string;
  dueDate?: string;
  sortOrder?: number;
}

export interface PriorArrearItem {
  id: string;
  period: string;
  grandTotal: number;
  paymentStatus: PaymentStatus;
}

export interface ComputedRoomBill extends RoomBill {
  elecUnits: number; // หน่วยไฟที่ใช้
  elecTotal: number; // รวมค่าไฟ
  waterUnits: number; // หน่วยน้ำที่ใช้
  waterTotal: number; // รวมค่าน้ำ
  grandTotal: number; // ยอดรวมเดือนนี้
  hasElecAnomaly: boolean;
  hasWaterAnomaly: boolean;
  priorArrears: PriorArrearItem[]; // รายการค้างชำระจากเดือนก่อนหน้า
  priorArrearsTotal: number; // ยอดค้างชำระสะสมจากเดือนก่อน
  totalWithArrears: number; // ยอดรวมทั้งสิ้น (เดือนนี้ + ค้างสะสม)
}

export interface DepositRecord {
  id: string;
  propertyId: string;
  roomNumber: string;
  tenantName: string;
  tenantPhone?: string;
  depositAmount: number; // เงินประกัน / มัดจำห้อง
  advanceRent: number; // ค่าเช่าล่วงหน้า
  depositDate: string; // วันที่รับมัดจำ YYYY-MM-DD
  status: DepositStatus;
  deductionAmount: number; // หักค่าเสียหาย / ค้างชำระ
  refundedAmount: number; // ยอดคืนสุทธิ
  settledDate?: string;
  note?: string;
}

export interface BackupBundle {
  app: 'SKLedger';
  version: number;
  exportedAt: string;
  period: string;
  properties: Property[];
  rooms: RoomBill[];
  deposits: DepositRecord[];
}

export interface StoredPasscodeLock {
  salt: string;
  passcodeHash: string;
  createdAt: string;
  updatedAt?: string;
}
