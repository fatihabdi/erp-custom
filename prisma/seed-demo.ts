// Data demo (opsional): akun tiap peran, data perusahaan, bahan baku, produk, BOM, pelanggan, dan dua proyek.
// Jalankan: npm run db:seed:demo   (setelah npm run db:migrate && npm run db:seed)
// Aman diulang: bila pelanggan demo sudah ada, tidak membuat data ganda. JANGAN dipakai di produksi.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma/client";
import { applyMovement, setBom } from "../src/lib/inventory";
import { createProduct } from "../src/lib/product";
import { createProject } from "../src/lib/project";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? "demo12345";
const USERS = [
  { email: "direktur@demo.test", name: "Direktur Demo", role: "DIREKTUR" },
  { email: "admin@demo.test", name: "Admin Demo", role: "ADMIN" },
  { email: "marketing@demo.test", name: "Marketing Demo", role: "MARKETING" },
  { email: "gudang@demo.test", name: "Gudang Demo", role: "GUDANG" },
  { email: "keuangan@demo.test", name: "Keuangan Demo", role: "KEUANGAN" },
  { email: "ketua.kayu@demo.test", name: "Ketua Kayu Demo", role: "KETUA_KAYU" },
  { email: "ketua.besi@demo.test", name: "Ketua Besi Demo", role: "KETUA_BESI" },
] as const;

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Seed demo tidak boleh dijalankan di produksi.");
  const gtf = await db.company.findUnique({ where: { code: "GTF" } });
  const sba = await db.company.findUnique({ where: { code: "SBA" } });
  if (!gtf || !sba) throw new Error("Jalankan `npm run db:seed` dulu.");

  if (await db.customer.findFirst({ where: { name: "SMA Negeri 1 Demo" } })) {
    console.log("Data demo sudah ada, dilewati.");
    return;
  }

  // Data perusahaan agar PDF tidak berisi placeholder.
  await db.company.update({
    where: { id: gtf.id },
    data: { address: "Jl. Industri No. 1, Jepara", city: "Jepara", phone: "0291-000000", email: "info@gtf.demo", bankName: "BCA", bankAccount: "1234567890", bankHolder: "Garindotama Furniture", signatoryName: "Direktur Demo", signatoryTitle: "Direktur" },
  });
  await db.company.update({
    where: { id: sba.id },
    data: { address: "Jl. Raya Demo No. 2, Semarang", city: "Semarang", phone: "024-000000", email: "info@sba.demo", bankName: "Mandiri", bankAccount: "9876543210", bankHolder: "CV Singgasana Benderang Abadi", signatoryName: "Direktur Demo", signatoryTitle: "Direktur" },
  });

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  for (const u of USERS) {
    const exists = await db.user.findUnique({ where: { email: u.email } });
    if (exists) continue;
    await db.user.create({
      data: { ...u, passwordHash: hash, companies: { create: [{ companyId: gtf.id }, { companyId: sba.id }] } },
    });
  }
  const director = await db.user.findUniqueOrThrow({ where: { email: "direktur@demo.test" } });

  const customers = await Promise.all([
    db.customer.create({ data: { name: "SMA Negeri 1 Demo", contact: "Bu Ratna", phone: "081200000001", address: "Jl. Pendidikan No. 5, Semarang" } }),
    db.customer.create({ data: { name: "PT Maju Kantor Demo", contact: "Pak Budi", phone: "081200000002", address: "Jl. Sudirman No. 10, Jakarta", taxId: "01.234.567.8-901.000" } }),
  ]);

  // Bahan baku
  const raw = [
    { code: "BB-001", name: "Kayu jati lembaran", unit: "lembar", unitCost: 350_000, minStock: 20, stock: 120 },
    { code: "BB-002", name: "Besi hollow 4x4", unit: "batang", unitCost: 85_000, minStock: 30, stock: 200 },
    { code: "BB-003", name: "Cat finishing", unit: "kg", unitCost: 60_000, minStock: 10, stock: 8 },
    { code: "BB-004", name: "Sekrup dan baut", unit: "set", unitCost: 5_000, minStock: 100, stock: 1500 },
  ];
  const mat: Record<string, string> = {};
  for (const r of raw) {
    const item = await db.item.create({ data: { kind: "RAW", code: r.code, name: r.name, unit: r.unit, unitCost: r.unitCost, minStock: r.minStock } });
    mat[r.code] = item.id;
    await db.$transaction((tx) =>
      applyMovement(tx, { itemId: item.id, type: "MASUK", qty: r.stock, unitCost: r.unitCost, supplier: "Supplier Demo", reference: "Saldo awal demo", userId: director.id }),
    );
  }

  // Produk (barang jadi)
  const products = [
    { name: "Meja siswa single", category: "SEKOLAH", type: "PRODUKSI", unit: "unit", size: "60 x 40 x 75 cm", material: "Besi hollow, papan jati", price: 650_000, cost: 420_000, bom: { "BB-001": 0.5, "BB-002": 2, "BB-003": 0.2, "BB-004": 1 } },
    { name: "Kursi siswa", category: "SEKOLAH", type: "PRODUKSI", unit: "unit", size: "40 x 40 x 80 cm", material: "Besi hollow, jati", price: 450_000, cost: 290_000, bom: { "BB-001": 0.3, "BB-002": 1.5, "BB-003": 0.15, "BB-004": 1 } },
    { name: "Meja kerja kantor", category: "KANTOR", type: "PRODUKSI", unit: "unit", size: "140 x 70 x 75 cm", material: "Jati, besi", price: 1_850_000, cost: 1_200_000, bom: { "BB-001": 2, "BB-002": 3, "BB-003": 0.5, "BB-004": 2 } },
    { name: "Lemari arsip besi", category: "KANTOR", type: "DAGANG", unit: "unit", size: "90 x 40 x 180 cm", material: "Besi", price: 2_400_000, cost: 1_900_000, bom: {} },
  ] as const;
  const itemIds: string[] = [];
  for (const p of products) {
    const { itemId } = await db.$transaction(async (tx) => {
      const r = await createProduct(tx, { name: p.name, category: p.category, type: p.type, unit: p.unit, size: p.size, material: p.material, price: p.price, cost: p.cost });
      const lines = Object.entries(p.bom).map(([code, qty]) => ({ materialId: mat[code], qty }));
      if (lines.length) await setBom(tx, r.itemId, lines);
      return r;
    });
    itemIds.push(itemId);
  }
  // Stok barang jadi awal: 40 meja siswa, 10 lemari arsip.
  await db.$transaction(async (tx) => {
    await applyMovement(tx, { itemId: itemIds[0], type: "MASUK", qty: 40, note: "Saldo awal demo", userId: director.id });
    await applyMovement(tx, { itemId: itemIds[3], type: "MASUK", qty: 10, unitCost: 1_900_000, supplier: "Supplier Demo", userId: director.id });
  });

  // Dua proyek: satu pesanan sekolah (GTF, tanpa PPN), satu pesanan kantor (SBA, PPN 11%).
  const due = (days: number) => new Date(Date.now() + days * 86_400_000);
  await db.$transaction(async (tx) => {
    await createProject(tx, { kind: "ORDER", name: "Pengadaan meja kursi SMAN 1", companyId: gtf.id, customerId: customers[0].id, orderRef: "DEMO-KO-001", dueDate: due(30), lines: [{ productId: itemIds[0], qty: 100, unitPrice: 650_000 }, { productId: itemIds[1], qty: 100, unitPrice: 450_000 }], userId: director.id });
    await createProject(tx, { kind: "ORDER", name: "Furnitur kantor PT Maju", companyId: sba.id, customerId: customers[1].id, orderRef: "DEMO-KO-002", dueDate: due(45), lines: [{ productId: itemIds[2], qty: 20, unitPrice: 1_850_000 }], userId: director.id });
  });

  console.log(`Data demo dibuat. Masuk dengan salah satu akun (kata sandi: ${DEMO_PASSWORD}):`);
  for (const u of USERS) console.log(`  ${u.role.padEnd(10)} ${u.email}`);
}

main().finally(() => db.$disconnect());
