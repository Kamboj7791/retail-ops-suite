# How AI was used

This file describes how the project was really made. Quoted prompts are copied from the project's
chat history, shortened where marked with […].

## Tools, and what they did

| Tool | Used for |
|---|---|
| Claude Code (VS Code extension, model Claude Opus 5.6) | Planning, code, tests, documentation, browser checks, Git commits |
| ChatGPT | Understanding assignment requirements, breaking the work into development phases, preparing and refining Claude Code prompts, reviewing implementation reports and screenshots, interpreting test results and GitHub workflows, and helping make technical and project decisions. |
| GitHub Actions | Lint, types, tests and build on every pull request |
| Gitleaks, `npm audit` | Looking for secrets and vulnerable packages before each push |

ChatGPT and Claude Code are the only AI tools I used. Claude Code wrote the application code, and I
did not change it by hand. I set the requirements and limits, decided between options, and approved
every plan and push. I opened and merged the pull requests myself. Commits made with Claude carry a `Co-Authored-By` line.

## Planning

1. **Plan before code.** The first prompt contained the whole assignment and asked for a plan
   only. I approved it with changes, such as stricter idempotency and session rules.
2. **One pull request at a time.** From pull request 4 on, each began with "inspect and plan" and went
   on after my approval. Seven branches: foundation, sign-in, inventory, orders, stock reservation,
   dashboard with assistant, brand page.
3. **Riskiest part early, and alone.** Pull request 4 only checked stock at approval and said so openly.
   Reservation got its own pull request, 5.
4. **Design before motion.** For the brand page I approved a static version first, then the
   scroll scene.

## Giving the AI context

- The assignment PDF, and the repository itself: every step started by reading the merged code.
- [docs/architecture.md](docs/architecture.md) and [docs/database.md](docs/database.md), updated in
  each pull request, so that later work followed the same rules.
- Decisions I made or approved, in writing: whole paise, one warehouse per order,
  rejected orders are final, only admins cancel approved orders.
- Rules enforced by tools and not by memory: lint forbids UI code from importing server code,
  and a database plugin refuses any query that is not limited to one company.

There is no rules file such as `CLAUDE.md`. The rules were in the prompts.

## Prompts that helped the most

**1. Limits that make claims checkable** (pull request 1)

> Do not claim integration tests passed unless they actually ran successfully.

Together with "Do not mark any requirement complete without actual verification", this is why each
report lists exact counts and what was not tested.

**2. Concrete rules for the dangerous part** (approval of the plan)

> Strengthen idempotency:
> - Handle concurrent requests using the same idempotency key.
> - Store and verify request hashes.
> - Reject reuse of the same key with a different payload.
> - Ensure retries do not duplicate inventory movements.

These became rules in the code with their own integration tests, including the same request sent
twice at the same moment.

**3. A stop before every step that cannot be undone** (each push)

> Push only feature/order-management.
>
> STRICT:
> - Do not modify main.
> - Do not force push.
>
> […] then stop for my review.

## Checking the output

Claude Code ran these checks and reported the results:

- **Tests against a real database.** Transactions do not exist on a standalone MongoDB, so tests run
  on a replica set, on versions 7.0 and 8.0. The case of two approvals for the last units is one
  of them.
- **Breaking the code on purpose.** In pull requests 1 to 6, rules were removed one by one to see
  whether a test fails. In pull request 3 this showed a gap in the tests, and retry code
  that could never run. The gap got a test and the code was removed.
- **A real browser** on the production build, in desktop and phone sizes, and looking at the
  screenshots.

My own review was mainly of the development reports, screenshots, test results, commits and pull
requests. The wrong name in the history, below, was found in such a review, with ChatGPT. I did not
read every source file line by line.

I have not yet run the application or tested its complete workflows myself. Live testing is pending
deployment.

## When the AI got it wrong

**The history named the wrong person.** ChatGPT identified this issue while reviewing the
implementation report with me. I asked Claude Code to investigate and correct the attribution.
Orders approved before pull request 5 held no stock, so a command reserves it later. The first version wrote these entries in the name of the
person who had approved the order, although they had not done it. The tests passed, because
none of them checked whose name was written. The request for the correction said:

> The original approver must not be shown as the person who performed a reservation later through
> reconciliation.

Commit `619539d` records it as a system action with the real time and names the approver
separately. The models now refuse an entry without a user anywhere else.

**The assistant page crashed on the first question. A browser check caught it.** The automated
tests passed, but in current Edge the page failed as soon as a question was asked. An effect
returned the result of `scrollIntoView()`. Newer browsers return a promise there, and React took it
for a clean-up function. Fixed in `c11fba0`.

**The sky was missing. Looking at screenshots caught it.** The first version of the scroll scene passed
its numeric checks (opacity, light level, positions), but the pictures had collapsed: two
stylesheets loaded in a different order than expected. The styles no longer depend on the order,
and the check now measures the size on screen. This was fixed before the commit `7277f74`.

**A check that proved nothing.** In pull request 4, 15 of 15 deliberately broken rules were "caught".
The test counts were blank: the tests had never started. The check was repeated with an unbroken
control run, which has to pass.

## What I learned

I learned about full-stack application architecture, authentication, role-based access,
multi-tenancy, inventory, order management and AI integration. I also learned about Git and GitHub
workflows, automated testing, debugging and deployment planning.

## Time spent

Approximately 16 hours (estimated two working days).
