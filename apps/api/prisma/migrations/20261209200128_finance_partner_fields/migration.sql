-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "assignedToId" TEXT,
ADD COLUMN     "caseId" TEXT;

-- AlterTable
ALTER TABLE "TestBooking" ADD COLUMN     "paymentStatus" TEXT NOT NULL DEFAULT 'unpaid';
