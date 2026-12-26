import type { PrismaClient } from "../src/generated/prisma/client.js";

const india = [
  "Aarav Sen",
  "Vihaan Raut",
  "Neel Venkataram",
  "Kabir Dey",
  "Dhruv Malhotra",
  "Rohan Kini",
  "Arjun Batra",
  "Ishaan Rao",
  "Sahil Desai",
  "Manav Kori",
  "Yash Nambiar",
];
const australia = [
  "Evan Ridge",
  "Lachlan Brooks",
  "Flynn Merritt",
  "Angus Hale",
  "Noah Selby",
  "Finn Archer",
  "Oscar Tully",
  "Jasper Finch",
  "Callum Wardell",
  "Hugo Parks",
  "Blake Winton",
];

export async function seed(db: PrismaClient) {
  await db.$transaction(
    async (tx) => {
      async function team(
        name: string,
        shortName: string,
        countryCode: string,
        names: string[],
      ) {
        const row = await tx.team.upsert({
          where: { shortName },
          create: { name, shortName, countryCode },
          update: {},
        });
        await tx.player.createMany({
          skipDuplicates: true,
          data: names.map((name, index) => ({
            name,
            teamId: row.id,
            battingOrder: index + 1,
            role:
              index < 4
                ? "Batter"
                : index === 4
                  ? "Wicketkeeper"
                  : index < 7
                    ? "All-rounder"
                    : "Bowler",
          })),
        });
        return row.id;
      }
      const teamAId = await team("India", "IND", "IN", india);
      const teamBId = await team("Australia", "AUS", "AU", australia);
      await tx.match.upsert({
        where: { id: "demo" },
        update: {},
        create: {
          id: "demo",
          title: "India vs Australia",
          teamAId,
          teamBId,
          status: "SCHEDULED",
          oversLimit: 20,
          currentSeq: 0,
        },
      });
    },
    { timeout: 20000 },
  );
}
