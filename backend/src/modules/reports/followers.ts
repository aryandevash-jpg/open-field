import type { Prisma } from "../../generated/prisma/client.js";
import { env } from "../../config/env.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { afterCommit } from "../../lib/realtime.js";
import { notify } from "../notifications/notification.service.js";

// Updates that are also emailed: the ones a reporter or follower acts on or
// waits for. Comments, "under review" and corrections stay in-app only.
const EMAILED = new Set([
  "REPORT_SUBMITTED", // the reviewer asked for more information
  "REPORT_VERIFIED",
  "REPORT_REJECTED",
  "REPORT_DUPLICATE",
  "REPORT_CLAIMED",
  "REPORT_WORK_COMPLETED",
  "REPORT_RESOLVED",
  "REPORT_REOPENED",
]);

// Sent after the change commits, only to verified addresses of users who did
// not turn report emails off. Never throws (the mailer logs failures).
const emailUpdate = (userIds: string[], reportId: string, title: string) => {
  if (userIds.length === 0) return;
  afterCommit(() => {
    void prisma.user
      .findMany({
        where: { id: { in: userIds }, emailNotifications: true, emailVerifiedAt: { not: null } },
        select: { email: true },
      })
      .then((users) =>
        Promise.all(
          users.map((user) =>
            sendMail({
              to: user.email,
              subject: title,
              text: [
                title,
                "",
                `See the report: ${env.APP_URL}/reports/${reportId}`,
                "",
                `You get these emails because you reported or follow this issue. Turn them off in your account settings: ${env.APP_URL}/settings`,
              ].join("\n"),
            })
          )
        )
      )
      .catch((error: unknown) => console.error("Report update email failed", error));
  });
};

// Tells everyone following a report about a change: the submitter (always)
// with `forSubmitter`, and users who subscribed with `forFollowers`. The
// person who made the change is skipped. Important updates are also emailed.
export const notifyReportFollowers = async (
  tx: Prisma.TransactionClient,
  report: { id: string; submittedByUserId: string },
  message: { type: string; forSubmitter: string; forFollowers: string },
  actorUserId: string
) => {
  const submitter = report.submittedByUserId === actorUserId ? [] : [report.submittedByUserId];
  await notify(tx, submitter, { type: message.type, title: message.forSubmitter, reportId: report.id });
  const subscribers = await tx.reportSubscription.findMany({
    where: { reportId: report.id, userId: { notIn: [report.submittedByUserId, actorUserId] } },
    select: { userId: true },
  });
  const followers = subscribers.map((s) => s.userId);
  await notify(tx, followers, { type: message.type, title: message.forFollowers, reportId: report.id });

  if (EMAILED.has(message.type)) {
    emailUpdate(submitter, report.id, message.forSubmitter);
    emailUpdate(followers, report.id, message.forFollowers);
  }
};
