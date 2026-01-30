import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Starting seed...");

  // 1. Cleanup existing data
  console.log("Cleaning up existing data...");
  await prisma.transaction.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.billSplit.deleteMany();
  await prisma.expenseParticipant.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.bill.deleteMany();
  // Users must be deleted carefully due to circular dependencies (ownerId in flats)
  // We'll delete flats first, then users
  await prisma.flat.deleteMany();
  await prisma.user.deleteMany();

  console.log("✅ Cleanup complete");

  // 2. Create Users
  console.log("Creating users...");
  const hashedPassword = await bcrypt.hash("password123", 10);

  // Main User (You)
  const mainUser = await prisma.user.create({
    data: {
      userName: "Tejinder Singh",
      email: "tejinder@example.com",
      password: hashedPassword,
      role: "admin",
      avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Tejinder",
    },
  });

  // Flatmates
  const alice = await prisma.user.create({
    data: {
      userName: "Alice Johnson",
      email: "alice@example.com",
      password: hashedPassword,
      avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Alice",
    },
  });

  const bob = await prisma.user.create({
    data: {
      userName: "Bob Smith",
      email: "bob@example.com",
      password: hashedPassword,
      avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Bob",
    },
  });

  const charlie = await prisma.user.create({
    data: {
      userName: "Charlie Brown",
      email: "charlie@example.com",
      password: hashedPassword,
      avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Charlie",
    },
  });

  console.log("✅ Users created");

  // 3. Create Flat
  console.log("Creating flat...");
  const flat = await prisma.flat.create({
    data: {
      name: "Sunny Side Apartment",
      address: "123 Sunshine Blvd, Tech City",
      joinCode: "SUNNY123", // Easy code for testing
      rent: 24000, // Monthly rent
      monthlyBudget: 50000,
      ownerId: mainUser.id,
      members: {
        connect: [
          { id: mainUser.id },
          { id: alice.id },
          { id: bob.id },
          { id: charlie.id },
        ],
      },
    },
  });

  // Update users with flatId (Prisma might handle this via connect, but explicit update ensures consistency)
  await prisma.user.updateMany({
    where: {
      id: { in: [mainUser.id, alice.id, bob.id, charlie.id] },
    },
    data: { flatId: flat.id },
  });

  console.log("✅ Flat created:", flat.name);

  // 4. Create Expenses
  console.log("Creating expenses...");

  // Expense 1: Groceries (Split Equally)
  const groceries = await prisma.expense.create({
    data: {
      type: "split",
      title: "Weekly Groceries",
      description: "Vegetables, milk, eggs, bread",
      amount: 2500,
      category: "groceries",
      status: "pending",
      flatId: flat.id,
      createdById: mainUser.id,
      participants: {
        create: [
          { userId: mainUser.id, share: 625, isPaid: true, paidAt: new Date() },
          { userId: alice.id, share: 625, isPaid: false },
          { userId: bob.id, share: 625, isPaid: false },
          { userId: charlie.id, share: 625, isPaid: false },
        ],
      },
    },
  });

  // Expense 2: WiFi Bill (Split Equally, One person paid)
  await prisma.expense.create({
    data: {
      type: "split",
      title: "WiFi Bill April",
      description: "High speed plan",
      amount: 1200,
      category: "internet",
      status: "pending",
      flatId: flat.id,
      createdById: alice.id,
      participants: {
        create: [
          { userId: mainUser.id, share: 300, isPaid: false },
          { userId: alice.id, share: 300, isPaid: true, paidAt: new Date() },
          { userId: bob.id, share: 300, isPaid: false },
          { userId: charlie.id, share: 300, isPaid: false },
        ],
      },
    },
  });

  // Expense 3: Pizza Party (Bob paid, Charlie owes)
  await prisma.expense.create({
    data: {
      type: "split",
      title: "Pizza Night",
      description: "Domino's party",
      amount: 1500,
      category: "other",
      status: "settled",
      flatId: flat.id,
      createdById: bob.id,
      participants: {
        create: [
          { userId: bob.id, share: 1500, isPaid: true, paidAt: new Date() },
          // This example assumes Bob paid for everyone, but let's just make it a simple split
          // Actually, let's say Bob paid 1500, and everyone owes him
          // But for "settled" status, everyone must have paid.
          // Let's make it pending so we can see it in valid dues.
        ],
      },
    },
  });

  // Create a proper split for Pizza where Bob paid for everyone
  const pizzaExpense = await prisma.expense.create({
    data: {
      type: "split",
      title: "Pizza Night V2",
      description: "Domino's party properly split",
      amount: 2000,
      category: "food", // Note: frontend uses lowercase keys
      status: "pending",
      flatId: flat.id,
      createdById: bob.id,
      participants: {
        create: [
          { userId: mainUser.id, share: 500, isPaid: false },
          { userId: alice.id, share: 500, isPaid: false },
          { userId: charlie.id, share: 500, isPaid: false },
          { userId: bob.id, share: 500, isPaid: true, paidAt: new Date() },
        ],
      },
    },
  });

  console.log("✅ Expenses created");

  // 5. Create Bills (Recurring)
  console.log("Creating bills...");

  await prisma.bill.create({
    data: {
      title: "Electricity Bill",
      description: "Monthly power consumption",
      amount: 3200,
      category: "utilities",
      status: "pending",
      dueDate: new Date(new Date().setDate(new Date().getDate() + 5)), // Due in 5 days
      flatId: flat.id,
      createdById: mainUser.id,
      splits: {
        create: [
          { userId: mainUser.id, amount: 800, isPaid: false },
          { userId: alice.id, amount: 800, isPaid: false },
          { userId: bob.id, amount: 800, isPaid: false },
          { userId: charlie.id, amount: 800, isPaid: false },
        ],
      },
    },
  });

  console.log("✅ Bills created");

  console.log("🌱 Seeding finished.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
