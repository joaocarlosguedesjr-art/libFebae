import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma";

const prisma = new PrismaClient();

async function main() {
  const books = await prisma.book.findMany({
    where: {
      OR: [{ coverImageUrl: null }, { coverImageUrl: "" }],
    },
    select: {
      workNumber: true,
      title: true,
      author: true,
      medium: true,
    },
    orderBy: [{ author: "asc" }, { title: "asc" }],
  });

  const lines = ["Nome;Autor", ...books.map((b) => `${b.title};${b.author}`)];

  const outDir = path.join(process.cwd(), "data");
  const csvPath = path.join(outDir, "livros-sem-capa.csv");
  fs.writeFileSync(csvPath, lines.join("\n"), "utf8");

  console.log(`Total sem capa: ${books.length}`);
  console.log(`Arquivo: ${csvPath}`);
  console.log("");
  console.log("Nome | Autor");
  console.log("-".repeat(60));
  for (const b of books) {
    console.log(`${b.title} | ${b.author}`);
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
