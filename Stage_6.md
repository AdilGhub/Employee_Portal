# Stage 6 --- Travel & Expenses Management

## Complete module specification and plain-English explanation

> **Purpose of this document:** Explain the complete Stage 6 module
> while preserving every requirement in the implementation brief. This
> is not a reduced summary. It is the functional, security, data, API,
> UI, testing and completion specification that should guide
> implementation and review.
>
> **Non-negotiable rule:** Do not omit, weaken, simplify away or
> silently defer any requirement in this document. If a requirement
> cannot be completed because a dependency, business rule or environment
> setting is missing, report it explicitly as unresolved. Do not claim
> the module is complete until the required behavior is implemented and
> verified.

------------------------------------------------------------------------

# 1. Module purpose and scope

Travel & Expenses Management controls two related business processes:

1.  **Travel requisitions:** Employees request authorization for
    business travel before the trip.
2.  **Expense claims and reimbursement:** Employees submit eligible
    business expenses, supporting receipts and reimbursement requests.
    Authorized reviewers verify the claims, and Finance records the
    reimbursement.

The module must provide a complete end-to-end workflow for employees,
managers, Finance Admins and other permitted administrators. It must
maintain a reliable history of requests, reviews, corrections,
decisions, documents and payment records.

The module must be implemented inside the existing Employee Portal /
HRMS. It must not become a separate application or duplicate existing
infrastructure.

## 1.1 Existing technology constraints

-   Next.js 16 App Router.
-   JavaScript only. Do not introduce TypeScript.
-   MongoDB Atlas with Prisma ORM v6.
-   Reuse the existing authentication, session management, RBAC, CSRF
    protection, audit logging, notifications, UI components, theme and
    portal layouts.
-   Follow existing project conventions and service/API patterns.
-   Preserve all existing Leave, Attendance and Payroll functionality.
-   Do not weaken existing security or remove existing features to make
    Stage 6 work.

------------------------------------------------------------------------

# 2. Roles and access control

All access control must be enforced by the server for every protected
API, service operation, document access and data query. Hiding a
frontend button is not security.

## 2.1 Employee

An employee must be able to:

-   Create and view their own travel requisitions.
-   Submit expense claims.
-   Upload supporting receipts and documents.
-   View their own claim status.
-   View their own approval history.
-   View their own reimbursement details.
-   Edit or withdraw a request only when its current status permits that
    action.

An employee must never be able to access another employee's travel
requests, claims, receipts or reimbursement records by changing an ID or
making a direct API request.

## 2.2 Manager

A manager must be able to:

-   View requests belonging to employees they currently manage.
-   Approve or reject travel requisitions within their assigned approval
    authority.
-   Approve or reject expense claims within their assigned approval
    authority.
-   Add decision comments.
-   Access supporting documents only for requests they are authorized to
    review.

A manager must not:

-   View unrelated employees' requests.
-   Approve their own requests or claims.
-   Make a decision after their authority has ended.
-   Bypass the approval workflow through a direct API call.

The current manager relationship and approval authority must be checked
at decision time, not trusted solely from information captured when the
request was created.

## 2.3 Finance Admin

Finance Admin must be able to:

-   Manage expense policies.
-   Manage reimbursement categories.
-   Review claims that have reached the Finance stage.
-   Verify receipts.
-   Flag discrepancies.
-   Process reimbursements.
-   Record approved deductions and adjustments with reasons.
-   View payment records and reimbursement history.
-   View finance reports and exports.
-   Access documents required for financial verification.

Finance Admin must not approve their own claims.

Finance access must be limited to the Travel & Expenses financial
information required for this module. Do not grant unrelated access to
confidential HR or system data.

## 2.4 HR Admin

HR Admin may access only permitted employee and travel-related
administrative information.

HR Admin must not access:

-   Payroll.
-   Salary structures.
-   Bank details.
-   Tax declarations.
-   Confidential financial records.

Do not accidentally grant HR Admin Finance Admin capabilities.

## 2.5 IT Admin

IT Admin must not have Travel & Expenses administration access unless an
existing explicit permission grants it.

Do not grant access simply because IT Admin is an administrator role.

## 2.6 Super Admin

Super Admin has full administrative access, subject to the existing
authentication, session and audit controls.

## 2.7 Authorization requirements

-   Enforce permissions server-side on every relevant route and service.
-   Verify record ownership and manager hierarchy.
-   Prevent self-approval.
-   Validate the actor's role and authority at the moment of each
    decision.
-   Sanitize returned data according to the caller's permissions.
-   Do not trust employee IDs, manager IDs, statuses, payable amounts or
    financial values supplied by the browser.
-   Protect direct API calls as strictly as the visible UI.

------------------------------------------------------------------------

# 3. Travel requisition management

A travel requisition is an employee's request for authorization to
travel for business.

## 3.1 Information collected

The employee must be able to provide:

-   Purpose of travel.
-   Business justification.
-   Origin details.
-   Destination details.
-   Travel dates.
-   Travel type: domestic or international.
-   Mode of transport.
-   Accommodation requirements.
-   Estimated travel expenses.
-   Optional supporting documents.

The application must validate required information, date ranges, amounts
and allowed values on the server.

## 3.2 Required capabilities

Implement:

-   Create a travel requisition.
-   Save a draft where the workflow supports drafting.
-   Submit a requisition for approval.
-   View the employee's travel requisition list and history.
-   View requisition details.
-   View submission and approval history.
-   Approve or reject through authorized manager and Finance workflow
    stages.
-   Add decision comments and rejection reasons.
-   Cancel or withdraw a request only when its status allows it.
-   Prevent invalid or out-of-order status transitions.

## 3.3 Travel requisition lifecycle

The implementation brief gives this suggested high-level lifecycle:

`DRAFT → SUBMITTED → MANAGER_APPROVED → FINANCE_REVIEW → APPROVED / REJECTED → CANCELLED`

Interpretation:

  -----------------------------------------------------------------------
  Status                              Meaning
  ----------------------------------- -----------------------------------
  `DRAFT`                             The employee is preparing the
                                      request. It has not been submitted
                                      for approval.

  `SUBMITTED`                         The employee has submitted the
                                      request. It is awaiting the next
                                      authorized review.

  `MANAGER_APPROVED`                  The authorized manager has approved
                                      the business need for travel.

  `FINANCE_REVIEW`                    Finance is reviewing the financial
                                      details and policy compliance.

  `APPROVED`                          The required approval process is
                                      complete and the travel request is
                                      approved.

  `REJECTED`                          An authorized reviewer rejected the
                                      request. A reason should be
                                      recorded.

  `CANCELLED`                         The request was cancelled through
                                      an allowed workflow action.
  -----------------------------------------------------------------------

The exact transition rules must be implemented consistently and enforced
by the backend. The suggested lifecycle is not permission to skip a
stage or allow arbitrary status changes.

**Critical rule:** A submitted travel request is not an approved travel
request. Submission must never be treated as approval.

The implementation must define which actor may perform each transition,
validate the current status, record the decision and prevent invalid
transitions.

## 3.4 Example

An employee needs to visit a customer in another city. They submit the
business reason, destination, dates, transport mode, accommodation
requirement and estimated expenses. The manager reviews the business
need. Finance reviews the financial details. The request becomes
approved only after the required approvals are complete.

------------------------------------------------------------------------

# 4. Expense claim management

An expense claim is a request for reimbursement of money spent for an
eligible business purpose.

## 4.1 Claim eligibility

Employees must be able to:

-   Submit a claim linked to an approved travel requisition; or
-   Submit an eligible standalone business expense where the applicable
    company policy permits it.

The backend must verify whether a linked travel requisition exists,
belongs to the employee and is in a status that permits the claim.
Standalone claims must be permitted by the applicable policy, not simply
accepted because the browser omitted a travel request ID.

## 4.2 Supported expense categories

Support the following example categories:

-   Travel expenses.
-   Accommodation.
-   Meals.
-   Local transportation.
-   Fuel and mileage.
-   Communication expenses.
-   Other configurable business expenses.

Categories must be configurable rather than permanently hardcoded as the
only possible company categories.

## 4.3 Multiple expense entries per claim

One expense claim must support multiple expense entries.

Each expense entry must contain:

-   Expense category.
-   Expense date.
-   Description.
-   Business purpose.
-   Amount.
-   Currency.
-   Receipt attachment where required.
-   Linked travel requisition, if applicable.

The system must validate each item and the claim as a whole. It must not
accept browser-calculated totals or payable values without recalculating
and verifying them on the server.

## 4.4 Required claim capabilities

Implement:

-   Create an expense claim.
-   Add multiple expense entries.
-   Edit or remove entries only while the claim's status permits it.
-   Link eligible claims to approved travel requisitions.
-   Support policy-permitted standalone claims.
-   Upload and securely access receipts.
-   Submit the claim.
-   View claim details and status.
-   View approval and correction history.
-   Withdraw or edit only when allowed by the lifecycle.
-   Support manager review where required by the configured workflow.
-   Support Finance verification and processing.

------------------------------------------------------------------------

# 5. Configurable expense policies

Company reimbursement rules must be configurable. Do not hardcode
company policy amounts as universal rules.

## 5.1 Policy settings

Implement policy configuration for:

-   Category-wise reimbursement limits.
-   Daily meal limits.
-   Mileage rates.
-   Receipt requirements.
-   Eligible expense categories.
-   Currency rules.
-   Currency conversion rules.
-   Claim submission deadlines.
-   Exceptions requiring additional approval.

## 5.2 Effective dates and versions

Policy values must be stored with effective dates and versions.

The system must apply the policy that is applicable to the relevant
claim or expense period. A later policy change must not silently rewrite
how an earlier claim was evaluated.

The implementation must make the policy version used for review
reproducible and auditable.

## 5.3 Policy validation

The server must verify:

-   The category is eligible.
-   The expense date is within the applicable policy period.
-   The amount is within the relevant limit or is flagged as an
    exception.
-   Required receipts are attached.
-   Submission deadlines are respected.
-   Currency and conversion rules are applied consistently.
-   Any exception requiring additional approval is routed appropriately.

The actual monetary limits, rates, deadlines and conversion rules must
come from authorized company configuration. Do not invent company policy
values.

------------------------------------------------------------------------

# 6. Approval workflow

The module must implement a proper approval workflow for travel
requisitions and expense claims.

## 6.1 Manager review

The manager must be able to:

-   View requests from employees they currently manage.
-   Review relevant request or claim information.
-   Review supporting documents when authorized.
-   Approve or reject within assigned authority.
-   Add comments.
-   Provide a rejection reason where applicable.

The backend must verify the current manager relationship at the time of
decision.

## 6.2 Finance review

Finance must be able to:

-   Review claims that have reached the Finance stage.
-   Verify amounts and supporting receipts.
-   Check policy compliance.
-   Flag discrepancies.
-   Approve or reject where authorized.
-   Return a claim for correction where appropriate.
-   Record review comments and reasons.

## 6.3 Return for correction

Implement a return-for-correction workflow where appropriate.

The workflow must record:

-   Who returned the request or claim.
-   When it was returned.
-   The reason or comment.
-   The status before return.
-   The new status.
-   What action is expected next.

The employee must be able to understand why correction is required and
resubmit only through a valid transition. A returned claim must not be
treated as approved or paid.

## 6.4 Approval history

Every important decision must create a history entry containing:

-   Actor.
-   Timestamp.
-   Previous status.
-   New status.
-   Comments or reason.

Approval history must be protected from unauthorized modification and
included in relevant detail views.

## 6.5 Notifications

Send notifications to relevant users when meaningful workflow events
occur, including submission, approval, rejection, return for correction,
cancellation and reimbursement status changes.

Use the existing notification infrastructure. Do not create an unrelated
notification system.

## 6.6 Concurrency and duplicate-decision protection

Prevent duplicate or conflicting decisions through:

-   Conditional status updates.
-   Version checks or equivalent optimistic concurrency control.
-   Transactions where required.
-   Appropriate uniqueness and integrity constraints.

If two reviewers or repeated requests attempt conflicting actions, only
a valid transition should succeed. The system must not create duplicate
approvals or inconsistent payment records.

## 6.7 Self-approval and unauthorized decisions

-   Prevent a manager or Finance Admin from approving their own request
    or claim.
-   Verify the actor's role and authority on the server.
-   Reject unauthorized direct API calls.
-   Never rely on frontend-only restrictions.

------------------------------------------------------------------------

# 7. Reimbursement processing

Reimbursement processing records the company's decision to pay an
approved claim and the details of that payment.

## 7.1 Finance capabilities

Finance Admin must be able to:

-   View approved expense claims awaiting reimbursement.
-   Verify the payable amount.
-   Record approved deductions.
-   Record adjustments and their reasons.
-   Record a reimbursement reference number.
-   Record the payment date.
-   Record the payment method.
-   Mark a claim as paid.
-   View reimbursement history.

## 7.2 Reimbursement lifecycle

The suggested high-level lifecycle is:

`APPROVED → PROCESSING → PAID`

Other relevant outcomes include:

-   `REJECTED`
-   `RETURNED_FOR_CORRECTION`
-   `CANCELLED`

The implementation must define valid transitions and the roles allowed
to perform them. A claim must not be moved to `PAID` merely because a
user selects a button.

## 7.3 Mandatory payment details

A claim must not be marked as paid unless the required payment
information is present and valid:

-   Final payable amount.
-   Required adjustment or deduction details, with reasons where
    applicable.
-   Reimbursement reference number.
-   Payment date.
-   Payment method.

The server must validate these details at the time of the payment
transition.

## 7.4 Financial immutability

Once paid, financial records must be immutable.

If a correction is needed after payment:

-   Do not silently overwrite the original payment.
-   Create an auditable adjustment or reversal record.
-   Preserve the original payment details.
-   Record who made the correction, when and why.
-   Keep the history traceable.

## 7.5 Payment integration boundary

Do not implement actual bank transfers or a payment gateway. Stage 6
records reimbursement processing and payment details; it does not
transfer funds.

------------------------------------------------------------------------

# 8. Receipt and document security

Receipts and supporting documents may contain personal or financial
information. They must be protected throughout upload, storage, access
and deletion/retention handling.

## 8.1 Upload validation

-   Validate files using file signatures / magic bytes.
-   Do not trust file extensions or browser-provided MIME types alone.
-   Enforce configurable maximum file size.
-   Enforce allowed file types.
-   Reject invalid or unsupported files safely.

## 8.2 Private storage

-   Store files privately.
-   Do not expose public receipt URLs.
-   Reuse the existing private storage abstraction where available.
-   Do not introduce an incompatible second storage system.
-   Keep document metadata in the existing FileAsset infrastructure
    where appropriate.
-   Do not store sensitive documents in publicly accessible folders.

## 8.3 Authorized document access

Provide authorized server-side download/view endpoints.

Access rules:

-   Employees can access only their own documents.
-   Managers can access documents only for claims they are authorized to
    review.
-   Finance Admin can access documents required for financial
    verification.
-   Other roles must be denied unless explicitly authorized by existing
    permissions.

Log sensitive document access where appropriate.

## 8.4 Production storage safety

If persistent production storage is not configured, fail safely.

Do not silently store receipts on ephemeral Vercel server disk.
Temporary serverless filesystem storage is not a reliable persistent
document store.

------------------------------------------------------------------------

# 9. Database and data integrity

Design appropriate Prisma models and enums using the existing schema
conventions. Names may be adapted to fit existing project conventions,
but the required business concepts must be represented.

## 9.1 Required data concepts

  -----------------------------------------------------------------------
  Model / concept                     Responsibility
  ----------------------------------- -----------------------------------
  `TravelRequisition`                 Travel request details, employee
                                      ownership, lifecycle and approval
                                      state.

  `ExpenseClaim`                      Claim header, employee ownership,
                                      status, totals and relevant travel
                                      linkage.

  `ExpenseItem`                       Individual expense entries within a
                                      claim.

  `ExpensePolicy`                     Configurable reimbursement rules
                                      with effective dates and versions.

  `ExpenseCategory` or equivalent     Configurable expense categories and
                                      eligibility.

  Approval history                    Actor, timestamp, previous status,
                                      new status and comments.

  Reimbursement records               Payment details, adjustments,
                                      reversals and reimbursement
                                      history.

  Supporting document metadata        Reuse `FileAsset` and existing
                                      document infrastructure where
                                      appropriate.
  -----------------------------------------------------------------------

Do not duplicate existing shared models unnecessarily.

## 9.2 Relationships and integrity

Implement:

-   Correct employee relations.
-   Correct manager/reviewer relations where needed.
-   Correct travel requisition to expense claim relationships.
-   Correct claim to expense item relationships.
-   Correct policy and category relationships.
-   Correct approval-history relationships.
-   Correct reimbursement relationships.
-   Appropriate unique identifiers.
-   Appropriate indexes for common lookups and queues.
-   Referential integrity.
-   Valid state transitions.
-   Versioning or optimistic concurrency where needed.
-   Transactional consistency for critical financial operations.

## 9.3 Money and currency

-   Store monetary values as integer paise or the equivalent smallest
    currency unit.
-   Do not use floating-point values for financial storage or
    calculations.
-   Store currency explicitly.
-   Apply currency conversion rules consistently.
-   Do not directly compare amounts in different currencies without a
    valid conversion.
-   Recalculate totals and payable amounts on the server.

## 9.4 Validation

Validate:

-   Dates and date ranges.
-   Amounts and non-negative/valid monetary values.
-   Currency.
-   Expense categories.
-   Policy eligibility.
-   Employee ownership.
-   Travel request linkage.
-   Document ownership and validity.
-   Status transitions.
-   Payment information.
-   All relationships and references.

The browser must not be the source of truth for financial or
authorization decisions.

------------------------------------------------------------------------

# 10. Backend services and APIs

Implement all required employee and admin API routes using the existing
architecture.

Use the service layer for business logic. API routes should:

1.  Authenticate the caller.
2.  Authorize the caller's role and record-level access.
3.  Validate request data.
4.  Apply CSRF protection to relevant mutations.
5.  Apply rate limiting where appropriate.
6.  Call the service layer.
7.  Return sanitized responses.
8.  Handle errors safely without leaking secrets or confidential data.

## 10.1 Required API capabilities

Implement API support for:

-   Travel requisition creation.
-   Travel requisition updates where status permits.
-   Travel requisition submission.
-   Employee travel history and details.
-   Travel requisition cancellation or withdrawal where permitted.
-   Manager approval decisions.
-   Expense claim creation.
-   Expense item management.
-   Expense claim submission.
-   Employee claim history and details.
-   Receipt upload.
-   Authorized receipt viewing/downloading.
-   Finance review and decisions.
-   Return-for-correction workflow.
-   Reimbursement processing.
-   Reimbursement history.
-   Expense policy administration.
-   Expense category administration.
-   Reports and exports.

## 10.2 API quality requirements

Implement:

-   Pagination.
-   Filtering.
-   Sorting.
-   Input validation.
-   Safe error handling.
-   CSRF validation for mutations.
-   Rate limiting where appropriate.
-   Sanitized response objects.
-   Record ownership checks.
-   Role and hierarchy checks.
-   Server-side amount and status calculation.

Never trust employee IDs, manager IDs, payable amounts, approval
statuses or financial values supplied by the browser without server-side
verification.

------------------------------------------------------------------------

# 11. Reports and exports

Finance Admin must have useful reports covering:

-   Travel requisitions by status.
-   Travel expenses by employee.
-   Travel expenses by department.
-   Expense category breakdown.
-   Pending approvals.
-   Pending reimbursements.
-   Paid reimbursements.
-   Policy violations.
-   Policy exceptions.
-   Monthly expense summaries.
-   Annual expense summaries.

Provide CSV export.

CSV output must protect against spreadsheet formula injection. Reports
and exports must enforce authorization and must not expose confidential
financial data to unauthorized roles.

------------------------------------------------------------------------

# 12. User interface and portal workflows

Implement real functional pages, not placeholder shells.

## 12.1 Employee Portal

Required route:

`/employee/travel-expenses`

The employee experience must include:

-   Travel requisition list.
-   Travel requisition creation.
-   Travel requisition details.
-   Approval timeline and history.
-   Expense claim list.
-   Expense claim creation.
-   Multiple expense entries per claim.
-   Receipt upload and secure receipt access.
-   Claim details.
-   Reimbursement status and authorized reimbursement details.
-   Status-appropriate edit, submit, withdraw or correction actions.

The employee must be able to understand what action is currently
required and why a request is pending, rejected or returned.

## 12.2 Admin Portal

Required route:

`/admin/travel-expenses`

The admin experience must include the relevant authorized work queues
and tools:

-   Travel approval queue.
-   Expense verification queue.
-   Reimbursement processing.
-   Expense policy management.
-   Expense category management.
-   Finance reports.

Role-based views must ensure HR Admin does not receive confidential
Finance capabilities and IT Admin receives no access without an explicit
existing permission.

## 12.3 Manager experience

Manager views must be available through the existing Employee Portal
manager experience. Do not create a separate application for managers.

Managers must see only the requests they are authorized to review.

## 12.4 UI quality

The UI must be:

-   Responsive.
-   Consistent with the existing theme.
-   Accessible.
-   User-friendly.
-   Integrated with existing shared components and portal layouts.

Include:

-   Loading states.
-   Empty states.
-   Success states.
-   Error states.
-   Confirmation states.

Do not leave Stage 2 placeholder content visible on completed Stage 6
pages.

The UI must be connected to real backend functionality. A page that only
displays static sample data or buttons without working API behavior is
not a completed implementation.

------------------------------------------------------------------------

# 13. Testing requirements

Create comprehensive tests. Tests must cover both allowed behavior and
attempts to bypass the rules.

## 13.1 Authorization and data isolation

Test:

-   Employee ownership and data isolation.
-   All six roles and unauthorized access.
-   Manager hierarchy.
-   Current manager authority at decision time.
-   Self-approval prevention.
-   HR Admin denial for payroll, salary, bank and tax information.
-   IT Admin denial unless explicitly authorized.
-   Finance Admin access limited to the required Finance workflows.
-   Super Admin permissions.

## 13.2 Workflow and state integrity

Test:

-   Valid and invalid lifecycle transitions.
-   Submission does not equal approval.
-   Manager approval and rejection.
-   Finance review and decisions.
-   Return-for-correction behavior.
-   Withdrawal and cancellation restrictions.
-   Duplicate submissions.
-   Concurrent approvals.
-   Conflicting decisions.
-   Reimbursement processing.
-   Required payment details before marking paid.
-   Immutability of paid financial records.
-   Auditable adjustments and reversals.

## 13.3 Policy and financial calculations

Test:

-   Category eligibility.
-   Category-wise limits.
-   Daily meal limits.
-   Mileage rates.
-   Receipt requirements.
-   Claim submission deadlines.
-   Exceptions requiring additional approval.
-   Effective dates and policy versions.
-   Currency handling and conversion.
-   Integer smallest-unit monetary precision.
-   Server-side total and payable amount calculation.
-   Approved deductions and adjustments.

## 13.4 File and document security

Test:

-   Valid file signatures.
-   Invalid or mismatched file types.
-   File-size limits.
-   Private storage behavior.
-   Unauthorized document access.
-   Employee ownership restrictions.
-   Manager access restrictions.
-   Finance document access.
-   Sensitive document access logging where implemented.
-   Safe failure when production storage is not configured.

## 13.5 API, audit, notification and export behavior

Test:

-   CSRF and malformed requests.
-   Direct unauthorized API calls.
-   Input validation.
-   Safe error handling.
-   Audit history.
-   Notifications for relevant workflow events.
-   CSV formula injection protection.
-   Pagination, filtering and sorting.
-   Sanitized API responses.

## 13.6 Test reporting

Use mocked tests where appropriate, but clearly distinguish mocked tests
from live database integration tests.

Do not claim that mocked tests prove MongoDB transaction behavior or
real concurrent database behavior.

Report exact test counts and pass/fail results. Do not inflate counts or
describe unexecuted tests as passing.

------------------------------------------------------------------------

# 14. Strict project and database safety rules

The Stage 6 implementation must obey all of the following:

-   Do not run `prisma db push`.
-   Do not run migrations.
-   Do not reset the database.
-   Do not run destructive database operations.
-   Do not modify production database contents.
-   Do not create seed data in this module.
-   Do not implement or modify the Demo Viewer.
-   Do not implement or modify the centralized seed system.
-   Do not add business modules outside the instructor's nine modules.
-   Do not weaken existing security to make tests pass.
-   Do not remove existing functionality.
-   Do not silently change Leave behavior.
-   Do not silently change Attendance behavior.
-   Do not silently change Payroll behavior.

The Prisma schema may be updated and Prisma Client may be generated if
safe.

Run:

-   Prisma schema validation.
-   Prisma Client generation.
-   Production build.

If Prisma Client generation is blocked by Windows file locks:

-   Diagnose the lock safely.
-   Do not delete locked files.
-   Do not terminate unrelated processes.
-   Do not use destructive workarounds.

A database schema update is not the same as deploying that schema. Any
database push, migration or deployment must remain outside this
implementation task and require explicit approval.

------------------------------------------------------------------------

# 15. Final implementation report --- mandatory

At the end of implementation, provide a report containing all of these
sections:

1.  **Features implemented:** Describe the actual working behavior, not
    just files created.
2.  **Prisma models and enums:** List models and enums added or
    modified.
3.  **API routes and services:** List routes and service files created
    or modified, with their purpose.
4.  **UI pages and workflows:** List pages and explain which workflows
    actually work.
5.  **RBAC and security:** Explain role enforcement, ownership checks,
    document protection, self-approval prevention and financial
    immutability.
6.  **Tests:** List test suites and exact pass/fail counts. Identify
    mocked versus live database tests.
7.  **Prisma validation:** Report the actual result.
8.  **Prisma Client generation:** Report the actual result.
9.  **Production build:** Report the actual result.
10. **Limitations and unresolved issues:** List every incomplete
    requirement, external dependency and configuration need. Do not hide
    blockers.
11. **Database safety confirmation:** Explicitly confirm that no
    database push, migration, reset or destructive operation was
    performed.

Do not report a requirement as implemented merely because a model,
route, button or test file exists. Verify the actual end-to-end
behavior.

------------------------------------------------------------------------

# 16. End-to-end example: how the entire module works

This example connects the individual features into one business process.

1.  An employee needs to visit a customer for work.
2.  The employee creates a travel requisition and enters the business
    justification, origin, destination, dates, travel type, transport,
    accommodation requirements and estimated expenses.
3.  The employee submits the requisition. Its status becomes submitted;
    it is not yet approved.
4.  The employee's current authorized manager reviews the request and
    approves or rejects it with a comment.
5.  If manager-approved, Finance reviews the financial details and
    policy requirements.
6.  Once all required approval stages are complete, the travel
    requisition becomes approved.
7.  The employee takes the approved trip and keeps receipts for eligible
    business expenses.
8.  The employee creates an expense claim linked to the approved travel
    requisition.
9.  The employee adds multiple expense entries, such as accommodation,
    meals and local transportation. Each entry includes its date,
    description, business purpose, amount and currency.
10. The employee uploads receipts where policy requires them.
11. The employee submits the claim.
12. The manager reviews it where the workflow requires manager approval.
13. Finance checks the expense categories, policy version, limits,
    dates, receipts, currency and amounts.
14. If information is missing or incorrect, Finance returns the claim
    for correction with a recorded reason. The employee corrects and
    resubmits through the valid workflow.
15. If the claim is rejected, the rejection reason and decision history
    remain available to authorized users.
16. If approved, the claim moves to reimbursement processing.
17. Finance verifies the final payable amount and records any authorized
    deductions or adjustments with reasons.
18. Finance records the payment reference number, payment date and
    payment method.
19. Only when the required payment details are present can Finance mark
    the claim as paid.
20. The original payment record becomes immutable. Any later correction
    uses an auditable adjustment or reversal.
21. The employee can view the final status and authorized reimbursement
    details.
22. The system retains the request, expense, document-access, approval
    and payment history for authorized review and reporting.

------------------------------------------------------------------------

# 17. Completion standard --- no compromises

Stage 6 is complete only when all required parts work together:

-   Employee travel requisitions work end to end.
-   Manager review works with current hierarchy and self-approval
    protection.
-   Finance review works with the applicable policies and effective
    dates.
-   Expense claims support multiple entries and permitted standalone
    claims.
-   Receipt upload and access are private and authorized.
-   Return-for-correction and resubmission work correctly.
-   Reimbursement processing validates mandatory payment details.
-   Paid financial records cannot be silently changed.
-   Policies, categories, reports and CSV exports work.
-   Employee, Manager and Admin experiences are functional and
    role-correct.
-   All required API and service behavior is implemented.
-   Existing Leave, Attendance, Payroll and shared security
    infrastructure remain intact.
-   Comprehensive tests cover the required cases.
-   Prisma validation, Prisma Client generation and production build
    results are reported accurately.
-   Database safety rules are followed.
-   Every incomplete item is disclosed clearly.

**Do not reduce the scope to a basic travel form and an expense upload
page.** Stage 6 is a complete Travel & Expenses business module:
authorization before travel, controlled expense submission, policy-based
verification, auditable approvals, secure documents, reimbursement
recording, reporting and role-based access across the full workflow.


------------------------------------------------------------------------

# 18. Stage 6 Review, Gap Remediation & Verification Addendum

This addendum documents the Stage 6 comprehensive audit, gap remediation, and verification pass completed on **2026-12-08**:

## 18.1 Spending Limits & Exception Controls Added
- **Hotel & Lodging Caps**: `ExpensePolicy` supports `hotelPerNightLimitPaise` and `maxHotelNights`; `ExpenseItem` supports `nights`. Server calculates `policyLimitPaise = cappedNights * hotelPerNightLimitPaise` and caps `eligibleAmountPaise = min(actual, policyLimitPaise)`.
- **Meal Modes (No Double-Counting)**: `ExpensePolicy.mealLimitMode` (`COMBINED_DAILY` vs `PER_MEAL`) with `dailyMealLimitPaise`, `breakfastLimitPaise`, `lunchLimitPaise`, and `dinnerLimitPaise`.
- **Additional Category & Trip Caps**: `localTransportLimitPaise`, `parkingTollsLimitPaise`, `communicationLimitPaise`, `mileageRatePaisePerKm`, `priorApprovalThresholdPaise`, `domesticMaxTripPaise`, `internationalMaxTripPaise`, `allowedTravelClasses`, `applicableGrades`, and `destinationTier`.
- **Visible Limits Before Spending**: [EmployeeTravelExpensesClient.js](components/portal/EmployeeTravelExpensesClient.js) displays applicable policy limits and standalone-claim rules upfront and warns clearly if no active policy is configured.
- **Over-Limit Exception Workflow**: Over-limit submissions require `exceptionJustification`, default `netPayablePaise` to `totalEligibleAmountPaise` (`exceptionStatus = PENDING`), and require explicit `APPROVE_EXCEPTION` or `REJECT_EXCEPTION` by an authorized reviewer (`MANAGER` / `FINANCE_ADMIN` / `SUPER_ADMIN`).
- **Duplicate Claim & Receipt Protection**: Prevents reusing the same `receiptAssetId` across active/non-cancelled claims (`409`) and blocks duplicate active claims (`409`).
- **Rate Limiting**: Added `consumeRateLimit` on receipt upload (`POST /api/travel-expenses/receipts`).
