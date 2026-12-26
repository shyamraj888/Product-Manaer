import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("admin123", 10);

  const admin = await prisma.user.upsert({
    where: { email: "admin@protech.in" },
    update: {},
    create: {
      email: "admin@protech.in",
      name: "Admin",
      passwordHash,
      role: "ADMIN"
    }
  });

  const seedProducts = [
    {
      sku: "SP-G850",
      brand: "Motorola",
      name: "Moto G85 5G",
      category: "Smartphones",
      price: 17999,
      oldPrice: 20999,
      rating: 4.7,
      stock: 18,
      minStock: 8,
      unit: "Unit A · North",
      supplier: "Motorola Official",
      img: "https://fdn2.gsmarena.com/vv/bigpic/motorola-moto-g85.jpg",
      whiteStage: true,
      tags: "moto g85 5g motorola smartphone mobile android",
      watched: true
    },
    {
      sku: "SP-1601",
      brand: "Apple",
      name: "iPhone 16 Pro 128GB",
      category: "Smartphones",
      price: 119900,
      oldPrice: null,
      rating: 4.9,
      stock: 42,
      minStock: 12,
      unit: "Unit A · North",
      supplier: "Apple India Dist.",
      img: "https://upload.wikimedia.org/wikipedia/commons/2/2f/IPhone_16_Pro_-_black.jpg",
      whiteStage: false,
      tags: "apple iphone 16 pro smartphone titanium black",
      watched: false
    },
    {
      sku: "AU-9040",
      brand: "Bose",
      name: "QuietComfort Ultra Earbuds",
      category: "Audio",
      price: 25900,
      oldPrice: null,
      rating: 4.8,
      stock: 54,
      minStock: 15,
      unit: "Unit A · North",
      supplier: "Bose Authorized",
      img: "https://www.boseindia.com/cdn/shop/files/SF_QCUEB_black_gallery_1_816x612_x2_43bfe95e-7681-4203-81b5-335694519a63.png?v=1746359549",
      whiteStage: true,
      tags: "bose quietcomfort ultra earbuds wireless anc audio",
      watched: true
    },
    {
      sku: "AU-8812",
      brand: "Apple",
      name: "AirPods Max",
      category: "Audio",
      price: 59900,
      oldPrice: null,
      rating: 4.9,
      stock: 23,
      minStock: 8,
      unit: "Unit B · Central",
      supplier: "Apple India Dist.",
      img: "https://upload.wikimedia.org/wikipedia/commons/a/a5/Apple_AirPods_Max_7.jpg",
      whiteStage: false,
      tags: "apple airpods max headphones wireless spatial",
      watched: false
    },
    {
      sku: "AU-XM50",
      brand: "Sony",
      name: "WH-1000XM5 Headphones",
      category: "Audio",
      price: 29990,
      oldPrice: null,
      rating: 4.8,
      stock: 7,
      minStock: 12,
      unit: "Unit C · East",
      supplier: "Sony Pro Supply",
      img: "https://images.unsplash.com/photo-1662948261149-3f0a0ab0181b?fm=jpg&q=80&w=900&auto=format&fit=crop",
      whiteStage: false,
      tags: "sony wh-1000xm5 xm5 headphones black wireless",
      watched: false
    },
    {
      sku: "KT-2041",
      brand: "SMEG",
      name: "Coffee Machine BCC02 Black",
      category: "Kitchen",
      price: 89999,
      oldPrice: 99999,
      rating: 5.0,
      stock: 9,
      minStock: 15,
      unit: "Unit B · Central",
      supplier: "SMEG Global",
      img: "https://assets.4flow.cloud/BCC02BLMEU.jpg",
      whiteStage: true,
      tags: "smeg bcc02 coffee espresso machine kitchen black",
      watched: false
    },
    {
      sku: "KT-5510",
      brand: "SMEG",
      name: "Electric Kettle KLF03 Black",
      category: "Kitchen",
      price: 18900,
      oldPrice: 21500,
      rating: 4.7,
      stock: 0,
      minStock: 12,
      unit: "Unit C · East",
      supplier: "SMEG Global",
      img: "https://m.media-amazon.com/images/I/51xVSua0E1S.jpg",
      whiteStage: true,
      tags: "smeg klf03 electric kettle kitchen black",
      watched: false
    },
    {
      sku: "PN-4010",
      brand: "Asian Paints",
      name: "Asian Paints Pink Color Box",
      category: "Paints",
      price: 1850,
      oldPrice: null,
      rating: 4.8,
      stock: 34,
      minStock: 10,
      unit: "Unit A · North",
      supplier: "Asian Paints Depot",
      img: "https://banner2.cleanpng.com/20190422/ho/kisspng-asian-paints-primer-putty-goel-paints-asian-paints-interior-wall-primer-coverage-image-1713897030344.webp",
      whiteStage: true,
      tags: "asian paints pink rose color box bucket wall",
      watched: false
    }
  ];

  for (const item of seedProducts) {
    const product = await prisma.product.upsert({
      where: { sku: item.sku },
      update: {},
      create: item
    });

    const existingLog = await prisma.historyLog.findFirst({
      where: { sku: product.sku, type: "Created" }
    });
    if (!existingLog) {
      await prisma.historyLog.create({
        data: {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          type: "Created",
          delta: `+${product.stock}`,
          note: "Initial stock",
          userId: admin.id,
          actor: admin.name
        }
      });
    }
  }

  console.log("Seed complete. Login: admin@protech.in / admin123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
