import type { Prisma } from "../../generated/prisma/client.js";
import { notify } from "../notifications/notification.service.js";

// Tells everyone following a report about a change: the submitter (always)
// with `forSubmitter`, and users who subscribed with `forFollowers`. The
// person who made the change is skipped.
export const notifyReportFollowers = async (
  tx: Prisma.TransactionClient,
  report: { id: string; submittedByUserId: string },
  message: { type: string; forSubmitter: string; forFollowers: string },
  actorUserId: string
) => {
  await notify(tx, [report.submittedByUserId], { type: message.type, title: message.forSubmitter, reportId: report.id }, { exceptUserId: actorUserId });
  const subscribers = await tx.reportSubscription.findMany({
    where: { reportId: report.id, userId: { notIn: [report.submittedByUserId, actorUserId] } },
    select: { userId: true },
  });
  await notify(tx, subscribers.map((s) => s.userId), { type: message.type, title: message.forFollowers, reportId: report.id });
};
