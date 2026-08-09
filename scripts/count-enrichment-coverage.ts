import { PrismaClient } from "../src/generated/prisma";

const prisma = new PrismaClient();

async function main() {
  const all = await prisma.book.findMany({
    select: { synopsis: true, coverImageUrl: true },
  });
  const missingSyn = all.filter((b) => !b.synopsis?.trim()).length;
  const missingCover = all.filter((b) => !b.coverImageUrl?.trim()).length;
  const bothOk = all.filter(
    (b) => b.synopsis?.trim() && b.coverImageUrl?.trim()
  ).length;
  console.log(
    JSON.stringify(
      { total: all.length, bothOk, missingSyn, missingCover },
      null,
      2
    )
  );
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
