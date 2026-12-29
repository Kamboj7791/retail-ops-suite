import type { Metadata } from "next";
import styles from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { formatNumber } from "@/lib/format";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { isConfigured } from "@/server/modules/assistant/openrouter";
import { getAssistantUsage } from "@/server/modules/assistant/service";
import { AssistantChat } from "./assistant-chat";

export const metadata: Metadata = { title: "Assistant" };

const STOCK_QUESTIONS = ["Which products are running low?", "Which products will run out first?"];

export default async function AssistantPage() {
  const context = await requirePageContext();
  const usage = can(context.role, "assistant:usage") ? await getAssistantUsage(context) : null;
  const questions = can(context.role, "metrics:revenue")
    ? [...STOCK_QUESTIONS, "Show pending orders above 50,000", "What is our current order value?"]
    : [...STOCK_QUESTIONS, "Which orders are awaiting fulfilment?"];

  return (
    <>
      <h1 className={styles.title}>Assistant</h1>
      <p className={styles.lede}>
        Ask about products, stock, orders and more. It reads live data that your role can see, and cannot change anything.
      </p>
      {isConfigured() ? (
        <AssistantChat questions={questions} />
      ) : (
        <p className={table.empty}>
          <strong>The assistant is not set up</strong>
          It needs an OpenRouter key on the server. Everything else works without it.
        </p>
      )}
      {usage ? (
        <p className={styles.note}>
          Your company in the last 30 days: {formatNumber(usage.questions)} {usage.questions === 1 ? "question" : "questions"},{" "}
          {formatNumber(usage.tokens)} tokens.
        </p>
      ) : null}
    </>
  );
}
