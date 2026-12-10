STAGE 11 — COMPLETE SERVICE DESK MANAGEMENT SYSTEM
==================================================

HR Helpdesk + IT Helpdesk + Finance Helpdesk + Facilities + Service Catalogue + SLA + Ticket Management
-------------------------------------------------------------------------------------------------------

1\. PRIMARY OBJECTIVE
---------------------

Implement a complete, production-oriented Service Desk Management module in the existing Employee Portal / HRMS.

This must be a functional, database-backed enterprise service management system, not a basic ticket submission form, static dashboard, prototype, or placeholder.

The module must allow employees to raise requests, report issues, submit documents, communicate with responsible departments, track progress, receive resolutions, and provide feedback.

It must provide separate operational queues for:

1.  HR Helpdesk.
    
2.  IT Helpdesk.
    
3.  Finance Helpdesk.
    
4.  Facilities and General Administration.
    

All departments must use a shared Service Desk engine while retaining their own categories, permissions, workflows, approval rules, assignment rules, SLAs, and reporting.

Implement:

*   Employee Service Portal.
    
*   Ticket creation and management.
    
*   Department-specific ticket queues.
    
*   Ticket assignment and reassignment.
    
*   Ticket lifecycle and status management.
    
*   Ticket priorities.
    
*   SLA management.
    
*   Escalation workflows.
    
*   Ticket conversations and internal notes.
    
*   Private attachment management.
    
*   Approval workflows.
    
*   Service catalogue.
    
*   Knowledge base and FAQs.
    
*   Department dashboards.
    
*   Super Admin dashboard.
    
*   Notifications and reminders.
    
*   IT asset management.
    
*   Ticket feedback and satisfaction.
    
*   Reports and analytics.
    
*   Cross-module integrations.
    

Do not stop after implementing backend APIs. Complete the actual employee-facing and administrator-facing interfaces.

2\. EXISTING PROJECT ARCHITECTURE — NON-NEGOTIABLE
==================================================

Existing technology:

*   Next.js 16 App Router.
    
*   JavaScript only.
    
*   MongoDB Atlas.
    
*   Prisma ORM v6.
    
*   Existing authentication and session infrastructure.
    
*   Existing RBAC and permission checks.
    
*   Existing CSRF protection.
    
*   Existing rate limiting.
    
*   Existing audit logging.
    
*   Existing notification system.
    
*   Existing private file-storage infrastructure.
    
*   Existing SMTP configuration.
    
*   Existing shared design system and dashboard layouts.
    

Reuse existing implementations.

Before making changes, inspect:

*   schema.prisma.
    
*   Employee and User models.
    
*   Existing roles and permissions.
    
*   Existing session and authentication services.
    
*   Existing audit logging services.
    
*   Existing notification infrastructure.
    
*   Existing file-storage implementation.
    
*   Existing employee and admin layouts.
    
*   Existing API conventions.
    
*   Existing module navigation.
    
*   Existing dashboard components.
    
*   Existing database and transaction patterns.
    
*   Previous modules and their API contracts.
    

Do not introduce TypeScript, a second ORM, another authentication provider, or duplicate infrastructure.

Do not modify unrelated modules unnecessarily.

3\. ROLES AND AUTHORIZATION
===========================

Use the existing roles:

*   EMPLOYEE
    
*   MANAGER
    
*   HR\_ADMIN
    
*   FINANCE\_ADMIN
    
*   IT\_ADMIN
    
*   SUPER\_ADMIN
    
*   DEMO\_VIEWER
    

All permissions must be enforced server-side at API, service, and data-access levels.

Frontend visibility is not authorization.

EMPLOYEE
--------

May:

*   Create service tickets.
    
*   Select available service catalogue items.
    
*   View their own authorized tickets.
    
*   View permitted ticket conversations.
    
*   Add comments and attachments.
    
*   Respond to clarification requests.
    
*   Track status.
    
*   Cancel eligible tickets.
    
*   Reopen eligible resolved tickets.
    
*   View resolution details.
    
*   Submit ticket feedback.
    
*   Search authorized knowledge base articles.
    

Cannot:

*   View other employees' private tickets.
    
*   Read internal agent notes.
    
*   Change department assignments.
    
*   Change ticket ownership.
    
*   Assign tickets to agents.
    
*   Change priority without authorization.
    
*   Access department administration.
    
*   Access confidential HR, Finance, or IT information.
    

MANAGER
-------

May:

*   View their own tickets.
    
*   View team ticket summaries where policy permits.
    
*   Approve requests assigned to them.
    
*   Provide approval comments.
    
*   Track authorized team requests.
    
*   Receive relevant notifications.
    

Cannot:

*   Automatically view every direct report's confidential tickets.
    
*   Access confidential HR cases.
    
*   Access unrestricted Finance tickets.
    
*   Access restricted IT security incidents.
    
*   Approve their own requests.
    
*   Modify ticket records outside their authority.
    

HR\_ADMIN
---------

May:

*   Access authorized HR ticket queues.
    
*   Assign and reassign HR tickets.
    
*   Manage HR ticket categories.
    
*   Respond to HR requests.
    
*   Request employee documentation.
    
*   Manage HR service catalogue entries.
    
*   Configure HR-specific SLA and escalation policies.
    
*   Access authorized HR analytics.
    
*   Resolve HR tickets.
    
*   Manage confidential HR cases only when explicitly authorized.
    

HR\_ADMIN must not automatically receive unrestricted Payroll, salary, bank, tax, or financial access.

IT\_ADMIN
---------

May:

*   Access authorized IT queues.
    
*   Assign tickets to IT technicians.
    
*   Manage IT categories.
    
*   Manage IT service catalogue entries.
    
*   Process software and hardware requests.
    
*   Manage IT assets.
    
*   Track repairs and replacements.
    
*   Handle technical incidents.
    
*   Configure authorized IT SLAs.
    
*   View authorized IT analytics.
    

IT\_ADMIN must not receive unrestricted HR or Payroll access.

FINANCE\_ADMIN
--------------

May:

*   Access authorized Finance queues.
    
*   Assign finance tickets.
    
*   Review payroll clarification tickets within permitted access.
    
*   Review reimbursement and expense queries.
    
*   Request supporting documentation.
    
*   Process Finance ticket workflows.
    
*   Configure Finance categories and policies.
    
*   View Finance analytics.
    

A Finance ticket must not automatically grant unrestricted access to all salary, banking, tax, or payroll records.

Actual financial processing must remain within the existing authorized Finance and Payroll modules.

SUPER\_ADMIN
------------

Full authorized Service Desk administration, configuration, and oversight.

Access to confidential records must still be logged and handled according to security policy.

DEMO\_VIEWER
------------

*   Read-only.
    
*   Isolated demo tickets and records.
    
*   No access to real employee tickets.
    
*   No mutation endpoints.
    
*   No access to real attachments.
    
*   No cross-environment or cross-tenant data access.
    

4\. EMPLOYEE SERVICE PORTAL
===========================

Create a central employee service portal.

Suggested route:

/employee/service-desk

The portal should provide a clean interface where employees can raise requests without needing to understand internal department structures.

Employee dashboard
------------------

Display:

*   Total tickets.
    
*   Open tickets.
    
*   In-progress tickets.
    
*   Waiting for employee.
    
*   Waiting for approval.
    
*   Resolved tickets.
    
*   Recently updated tickets.
    
*   Tickets requiring employee action.
    
*   Pending clarification requests.
    
*   Recent notifications.
    

Provide a prominent Create Request action.

My Tickets
----------

Features:

*   View all authorized personal tickets.
    
*   Search by ticket number and subject.
    
*   Filter by department.
    
*   Filter by category.
    
*   Filter by status.
    
*   Filter by priority where visible.
    
*   Filter by creation date.
    
*   Sort by creation date and last update.
    
*   Pagination.
    
*   Open ticket detail.
    
*   View ticket conversation.
    
*   View status history.
    
*   Download authorized attachments.
    
*   Add comments.
    
*   Upload additional documents.
    
*   Cancel eligible tickets.
    
*   Reopen eligible tickets.
    
*   Submit feedback after resolution.
    

The employee must never gain access to another employee's ticket by changing a URL, ticket ID, or API parameter.

5\. TICKET CREATION
===================

Implement a complete ticket submission workflow.

Fields:

*   Ticket subject.
    
*   Department.
    
*   Service category.
    
*   Subcategory.
    
*   Service catalogue item, when applicable.
    
*   Description.
    
*   Request type.
    
*   Related employee or record, only when authorized.
    
*   Supporting attachments.
    
*   Required form fields based on selected service.
    
*   Additional details.
    
*   Priority, if employee selection is permitted by policy.
    

Department selection:

*   HR.
    
*   IT.
    
*   Finance.
    
*   Facilities / Administration.
    

The service catalogue may automatically determine the department.

Do not trust a client-supplied department or priority without server validation.

Ticket number
-------------

Generate a unique, human-readable ticket reference.

Example:

HR-2026-000125IT-2026-000126FIN-2026-000127

Use a collision-safe mechanism compatible with the existing MongoDB and Prisma architecture.

Do not rely on simple timestamp concatenation.

Submission validation
---------------------

*   Validate required fields.
    
*   Validate category and service availability.
    
*   Validate attachment type and size.
    
*   Prevent duplicate submissions where appropriate.
    
*   Apply rate limiting.
    
*   Sanitize input.
    
*   Prevent unauthorized employee or department references.
    
*   Store creation time and creator identity.
    
*   Record initial status history.
    
*   Generate audit information.
    
*   Trigger notifications.
    

Return a useful confirmation containing the ticket reference.

6\. HR HELPDESK
===============

Create a dedicated HR ticket queue.

Suggested route:

/admin/service-desk/hr

HR categories
-------------

Support configurable categories such as:

### Employee profile

*   Name correction.
    
*   Contact information correction.
    
*   Address correction.
    
*   Employee profile discrepancies.
    
*   Employee information updates.
    

### Employment documents

*   Employment certificate.
    
*   Experience letter.
    
*   Employment verification.
    
*   Joining documents.
    
*   Other authorized employment documents.
    

### Onboarding

*   Joining assistance.
    
*   Onboarding documentation.
    
*   Account activation coordination.
    
*   New employee process queries.
    

### Probation and confirmation

*   Probation clarification.
    
*   Confirmation status.
    
*   Probation documentation.
    

### Leave

*   Leave policy clarification.
    
*   Leave balance discrepancy.
    
*   Leave application assistance.
    
*   Leave process queries.
    

### Attendance

*   Attendance discrepancy.
    
*   Regularization assistance.
    
*   Shift clarification.
    
*   Attendance policy queries.
    

### Payroll coordination

*   Salary slip clarification.
    
*   Payroll process questions.
    
*   Salary deduction clarification.
    

Sensitive payroll data must remain subject to existing Finance/Payroll permissions.

### Benefits and policies

*   Employee benefits.
    
*   Insurance queries.
    
*   Company policies.
    
*   Employee handbook.
    
*   Workplace policy clarification.
    

### Resignation and exit

*   Resignation process.
    
*   Notice-period queries.
    
*   Exit formalities.
    
*   Employment document requests.
    

### Confidential workplace concerns

*   Workplace complaints.
    
*   Sensitive HR assistance.
    
*   Restricted employee relations cases.
    

Confidential cases must have restricted access and assignment.

Do not expose these tickets to all HR agents by default.

HR workflow
-----------

*   Receive ticket.
    
*   Validate category.
    
*   Assign to authorized HR agent.
    
*   Review employee information within authorized scope.
    
*   Request clarification or documents.
    
*   Add employee-visible response.
    
*   Add internal notes where needed.
    
*   Process request.
    
*   Resolve or reject with explanation.
    
*   Notify employee.
    
*   Allow eligible reopening.
    
*   Record full history.
    

7\. IT HELPDESK
===============

Create a dedicated IT ticket queue.

Suggested route:

/admin/service-desk/it

IT categories
-------------

Support configurable categories:

### Hardware

*   Laptop issue.
    
*   Keyboard.
    
*   Mouse.
    
*   Monitor.
    
*   Damaged hardware.
    
*   Replacement request.
    

### Software

*   Software installation.
    
*   Application errors.
    
*   License requests.
    
*   Software updates.
    

### Network

*   Wi-Fi.
    
*   LAN.
    
*   Internet connectivity.
    
*   VPN.
    
*   Network access.
    

### Email

*   Email configuration.
    
*   Email access.
    
*   Mail delivery issues.
    

### Account and access

*   Login issues.
    
*   Account activation assistance.
    
*   Access requests.
    
*   Authorized permission requests.
    

Never request employees to submit passwords or authentication secrets through tickets.

### Security incidents

*   Suspicious activity.
    
*   Suspected phishing.
    
*   Lost or stolen device.
    
*   Unauthorized access concern.
    
*   Security incident reporting.
    

Restricted security incidents must have special access permissions and audit logging.

### IT assets

*   New laptop.
    
*   Hardware replacement.
    
*   Repair request.
    
*   Asset return.
    
*   Missing equipment.
    
*   Warranty query.
    

### New employee setup

*   Laptop provisioning.
    
*   Software setup.
    
*   Account provisioning.
    
*   Equipment allocation.
    

IT workflow
-----------

*   Receive request.
    
*   Categorize and prioritize.
    
*   Assign to authorized technician.
    
*   Investigate.
    
*   Add updates.
    
*   Request information if needed.
    
*   Record repair or action.
    
*   Resolve.
    
*   Notify employee.
    
*   Allow eligible reopening.
    
*   Close and retain history.
    

IT asset management
-------------------

Implement basic IT asset management integrated with IT tickets.

Features:

*   Asset registration.
    
*   Asset ID.
    
*   Asset type.
    
*   Brand and model.
    
*   Serial number, with restricted visibility.
    
*   Purchase date.
    
*   Warranty expiry.
    
*   Asset status.
    
*   Assigned employee.
    
*   Assigned location.
    
*   Allocation date.
    
*   Return date.
    
*   Repair history.
    
*   Replacement history.
    
*   Asset notes.
    
*   Asset assignment and return records.
    

Asset lifecycle:

*   AVAILABLE.
    
*   ASSIGNED.
    
*   UNDER\_REPAIR.
    
*   DAMAGED.
    
*   LOST.
    
*   RETIRED.
    

Support asset allocation to employees.

Support employee exit asset-return tracking.

Do not allow ordinary employees to modify official asset records.

Prevent assigning the same available asset to multiple active employees.

IT asset changes must be audited.

8\. FINANCE HELPDESK
====================

Create a dedicated Finance ticket queue.

Suggested route:

/admin/service-desk/finance

Finance categories
------------------

### Payroll

*   Salary discrepancy.
    
*   Missing payslip.
    
*   Incorrect payslip.
    
*   Payroll clarification.
    
*   Salary deduction query.
    
*   Payroll processing clarification.
    

### Tax

*   Tax deduction clarification.
    
*   Tax declaration query.
    
*   Tax document assistance.
    
*   Tax statement clarification.
    

### Reimbursements

*   Reimbursement status.
    
*   Reimbursement discrepancy.
    
*   Missing reimbursement.
    
*   Claim rejection clarification.
    
*   Supporting bill query.
    

### Travel and expenses

*   Travel expense query.
    
*   Expense policy clarification.
    
*   Travel claim discrepancy.
    
*   Advance request clarification.
    
*   Reimbursement processing query.
    

### Bank and payment details

*   Bank account correction request.
    
*   Payment failure.
    
*   Payment status.
    
*   Authorized financial detail update request.
    

Sensitive bank changes require a secure verification workflow.

Do not accept or display full bank details in ordinary ticket conversations.

### Other Finance requests

*   Authorized financial statements.
    
*   Finance process clarification.
    
*   Other configurable Finance services.
    

Finance workflow
----------------

*   Receive ticket.
    
*   Validate category and ownership.
    
*   Assign to authorized Finance representative.
    
*   Review related financial record using existing permissions.
    
*   Request supporting documentation.
    
*   Verify the query.
    
*   Record investigation outcome.
    
*   Resolve or reject with explanation.
    
*   Notify employee.
    
*   Maintain audit history.
    

Important financial separation
------------------------------

A ticket is not a financial transaction.

Examples:

*   A reimbursement query must not directly initiate payment.
    
*   A payroll ticket must not directly modify finalized payroll.
    
*   A bank-detail ticket must not directly change bank information without secure verification.
    
*   A tax ticket must not directly modify statutory declarations.
    

Use existing Stage 5 Payroll and Stage 6 Travel & Expenses workflows for actual financial operations.

If a correction is required, route it through the authorized original module.

Never create an unapproved bank transfer or payment gateway.

9\. FACILITIES AND GENERAL ADMINISTRATION HELPDESK
==================================================

Create a dedicated Facilities / Administration queue.

Suggested route:

/admin/service-desk/facilities

Categories:

*   Office maintenance.
    
*   Air conditioning.
    
*   Furniture.
    
*   Desk and chair issues.
    
*   Housekeeping.
    
*   Access cards.
    
*   Parking.
    
*   Office supplies.
    
*   Meeting rooms.
    
*   Electrical issues.
    
*   Plumbing.
    
*   Office safety.
    
*   Building infrastructure.
    
*   General administration.
    

Support:

*   Assignment to facilities staff.
    
*   Location-based routing.
    
*   Maintenance scheduling.
    
*   Priority.
    
*   SLA.
    
*   Comments and attachments.
    
*   Resolution details.
    
*   Employee feedback.
    
*   Facilities analytics.
    

Do not force facilities requests into HR, IT, or Finance categories.

10\. TICKET LIFECYCLE AND STATUS MANAGEMENT
===========================================

Implement a consistent ticket lifecycle with validated transitions.

Suggested statuses:

*   SUBMITTED.
    
*   TRIAGED.
    
*   ASSIGNED.
    
*   IN\_PROGRESS.
    
*   WAITING\_FOR\_EMPLOYEE.
    
*   WAITING\_FOR\_APPROVAL.
    
*   WAITING\_FOR\_EXTERNAL\_PARTY.
    
*   ON\_HOLD.
    
*   ESCALATED.
    
*   RESOLVED.
    
*   CLOSED.
    
*   REOPENED.
    
*   REJECTED.
    
*   CANCELLED.
    

Not every transition is valid from every status.

Define transition rules.

Examples:

SUBMITTED → TRIAGED

TRIAGED → ASSIGNED

ASSIGNED → IN\_PROGRESS

IN\_PROGRESS → WAITING\_FOR\_EMPLOYEE

WAITING\_FOR\_EMPLOYEE → IN\_PROGRESS

IN\_PROGRESS → WAITING\_FOR\_APPROVAL

WAITING\_FOR\_APPROVAL → IN\_PROGRESS

IN\_PROGRESS → RESOLVED

RESOLVED → CLOSED

RESOLVED → REOPENED, if eligible

SUBMITTED → CANCELLED, if permitted

Any rejection must include an explanation.

Implement:

*   Server-side transition validation.
    
*   Role-based transition permissions.
    
*   Status history.
    
*   Transition actor.
    
*   Transition timestamp.
    
*   Transition reason.
    
*   Optimistic concurrency or equivalent safe update mechanism.
    
*   Prevention of duplicate status transitions.
    
*   Audit logging.
    

Never allow the frontend to update a ticket status directly without server validation.

11\. TICKET PRIORITY MANAGEMENT
===============================

Support configurable priorities:

*   CRITICAL.
    
*   HIGH.
    
*   MEDIUM.
    
*   LOW.
    

Priority examples:

CRITICAL:

*   Company-wide outage.
    
*   Serious security incident.
    
*   Major operational disruption.
    

HIGH:

*   Employee cannot access essential work systems.
    
*   Urgent business-impacting issue.
    

MEDIUM:

*   Payroll discrepancy.
    
*   Application issue.
    
*   Standard operational request.
    

LOW:

*   General information.
    
*   Non-urgent service request.
    

These are examples, not fixed automatic classifications.

Requirements:

*   Authorized priority assignment.
    
*   Priority changes with reasons.
    
*   Department-specific rules.
    
*   Category-specific default priorities.
    
*   SLA mapping.
    
*   Audit history.
    
*   Priority escalation rules.
    

Employee-selected priority must not automatically become the final operational priority without validation.

12\. SLA MANAGEMENT
===================

Implement a configurable SLA engine.

Support:

*   First-response SLA.
    
*   Resolution SLA.
    
*   Department-specific SLA.
    
*   Category-specific SLA.
    
*   Priority-specific SLA.
    
*   Service catalogue-specific SLA.
    
*   Business-hour calendars.
    
*   Holiday calendars.
    
*   Department working hours.
    
*   SLA start time.
    
*   SLA due time.
    
*   SLA pause conditions.
    
*   SLA resume conditions.
    
*   SLA breach detection.
    
*   SLA warning thresholds.
    
*   SLA compliance reporting.
    

Example configuration:

A critical IT issue may have a 15-minute first-response target, while a general HR document request may have a longer target.

These are illustrative only.

Authorized administrators must configure actual SLA values.

SLA pause rules
---------------

Allow configured pauses for:

*   Waiting for employee information.
    
*   Waiting for approval.
    
*   Waiting for external parties, if company policy permits.
    

Record:

*   Pause reason.
    
*   Pause start.
    
*   Resume time.
    
*   Actor.
    
*   Total paused duration.
    

Do not reset SLA timers simply because a ticket is reassigned.

Ensure calculations handle:

*   Time zones.
    
*   Weekends.
    
*   Holidays.
    
*   Working hours.
    
*   Daylight-saving differences where applicable.
    
*   Different department calendars.
    

13\. ESCALATION MANAGEMENT
==========================

Implement configurable escalation rules.

Features:

*   Approaching SLA alert.
    
*   SLA breach alert.
    
*   Escalation to department supervisor.
    
*   Escalation to department head.
    
*   Escalation to Super Admin where configured.
    
*   Critical incident escalation.
    
*   Escalation reason.
    
*   Escalation timestamp.
    
*   Escalation history.
    
*   Reassignment after escalation.
    
*   Notification to responsible stakeholders.
    

Prevent duplicate escalations.

Escalation must not bypass access control.

Do not claim automatic escalation works unless a real scheduled execution mechanism is implemented and verified.

14\. TICKET ASSIGNMENT AND DEPARTMENT QUEUES
============================================

Each department must have its own queue.

Features:

*   Unassigned queue.
    
*   Assigned to me.
    
*   Team queue.
    
*   In-progress queue.
    
*   Waiting queue.
    
*   Escalated queue.
    
*   Overdue queue.
    
*   Resolved queue.
    
*   Closed queue.
    

Authorized agents can:

*   Assign tickets.
    
*   Reassign tickets.
    
*   Accept assigned tickets.
    
*   Change priority.
    
*   Add internal notes.
    
*   Request clarification.
    
*   Resolve tickets.
    
*   Escalate tickets.
    

Validate:

*   Agent belongs to the authorized department.
    
*   Agent is active and eligible.
    
*   User has assignment permission.
    
*   Ticket is in an assignable status.
    
*   Reassignment reason is recorded when required.
    

Support configurable workload visibility.

Do not expose confidential tickets to agents who lack permission.

15\. TICKET CONVERSATIONS AND INTERNAL NOTES
============================================

Implement a conversation system for each ticket.

Employee-visible conversation:

*   Employee comments.
    
*   Agent responses.
    
*   Clarification requests.
    
*   Resolution explanation.
    
*   Authorized attachment references.
    

Internal-only information:

*   Internal notes.
    
*   Investigation notes.
    
*   Restricted security details.
    
*   Confidential HR notes.
    
*   Internal operational observations.
    

Every message must have:

*   Author.
    
*   Timestamp.
    
*   Message type.
    
*   Visibility.
    
*   Attachment references.
    
*   Edit history if editing is permitted.
    

Critical security rule:

An employee must never see internal notes through:

*   Ticket detail API.
    
*   Search API.
    
*   Export.
    
*   Notification payload.
    
*   Browser state.
    
*   Attachment references.
    

Do not rely on frontend hiding.

Sanitize responses at the server/service layer.

Prevent unauthorized editing or deletion of historical conversation records.

16\. PRIVATE ATTACHMENTS
========================

Reuse existing private file storage.

Support authorized attachments such as:

*   Screenshots.
    
*   Receipts.
    
*   PDF documents.
    
*   Images.
    
*   Supporting employment documents.
    
*   Technical logs where permitted.
    

Requirements:

*   File type validation.
    
*   File size limits.
    
*   Secure upload.
    
*   Private storage.
    
*   Authorization before download.
    
*   Short-lived signed access where supported.
    
*   Malware scanning integration where available.
    
*   Safe file names.
    
*   No executable uploads.
    
*   No permanent public URLs.
    
*   Audit attachment access where appropriate.
    
*   Attachment ownership and ticket association validation.
    

Never store permanent files in Vercel ephemeral storage.

Production must fail safely if required persistent storage is not configured.

Never expose private attachment URLs to unauthorized users.

17\. APPROVAL WORKFLOWS
=======================

Implement configurable approval workflows for services that require authorization.

Examples:

RequestPossible approvalNew laptopManager and ITSoftware accessManager and IT/securityProfile correctionHRBank details correctionAuthorized Finance verificationTravel advanceManager and FinanceSalary advanceApplicable policy and authorized approversOffice equipmentManager and Facilities

Features:

*   Configurable approval rules.
    
*   One-level approval.
    
*   Multi-level approval.
    
*   Conditional approval.
    
*   Approval comments.
    
*   Rejection reasons.
    
*   Approval history.
    
*   Reminder notifications.
    
*   Authorized delegation.
    
*   Approver reassignment.
    
*   Approval expiry or timeout policy.
    
*   Prevention of self-approval.
    
*   Separation of requester, approver, and processor where required.
    

Not every ticket needs approval.

A normal question or technical issue should not be forced through unnecessary approval.

Approval completion must not automatically execute unrelated financial or employment changes.

18\. SERVICE CATALOGUE
======================

Implement a configurable Service Catalogue.

Suggested route:

/employee/service-desk/catalogue

Employees should be able to choose a service rather than manually determining every ticket category.

Example catalogue:

HR:

*   Employment certificate.
    
*   Experience letter.
    
*   Profile correction.
    
*   Benefits clarification.
    
*   Leave policy query.
    

IT:

*   Laptop request.
    
*   Software access.
    
*   Wi-Fi issue.
    
*   Email issue.
    
*   Hardware replacement.
    
*   New employee IT setup.
    

Finance:

*   Payslip clarification.
    
*   Reimbursement query.
    
*   Tax clarification.
    
*   Payment status.
    

Facilities:

*   Office maintenance.
    
*   Access card.
    
*   Parking.
    
*   Office equipment.
    

Each service catalogue entry should support:

*   Service name.
    
*   Description.
    
*   Department.
    
*   Category.
    
*   Subcategory.
    
*   Required form fields.
    
*   Required attachments.
    
*   Approval workflow.
    
*   Default priority.
    
*   SLA policy.
    
*   Instructions.
    
*   Availability.
    
*   Eligibility rules.
    
*   Active/inactive status.
    
*   Effective dates.
    

Service catalogue forms must be dynamically validated on the server.

Do not trust client-supplied required-field definitions.

19\. KNOWLEDGE BASE AND FAQ
===========================

Implement a searchable knowledge base.

Suggested route:

/employee/service-desk/knowledge-base

Example article categories:

*   Leave policies.
    
*   Attendance rules.
    
*   Payroll FAQs.
    
*   Reimbursement policies.
    
*   Password reset instructions.
    
*   VPN setup.
    
*   Email configuration.
    
*   Onboarding guides.
    
*   Employee benefits.
    
*   Company policies.
    
*   IT troubleshooting.
    
*   Office facilities.
    

Features:

*   Article creation.
    
*   Editing.
    
*   Draft status.
    
*   Review and publishing.
    
*   Category management.
    
*   Search.
    
*   Tags.
    
*   Access control.
    
*   Version history.
    
*   Author information.
    
*   Published date.
    
*   Helpful/not-helpful feedback.
    
*   Related articles.
    
*   Link relevant articles during ticket creation.
    

Restricted internal articles must not be exposed to ordinary employees.

20\. IT ASSET MANAGEMENT
========================

Implement a functional asset management section within the IT Helpdesk.

Suggested route:

/admin/service-desk/it/assets

Features:

*   Register assets.
    
*   Edit asset information.
    
*   Assign assets.
    
*   Reassign assets.
    
*   Record returns.
    
*   Track repairs.
    
*   Track replacement.
    
*   Track warranties.
    
*   Track asset status.
    
*   View asset history.
    
*   Search assets.
    
*   Filter by employee, location, asset type, and status.
    
*   Export authorized reports.
    

Asset allocation must be validated against current status.

Asset assignment must not create duplicate active allocations.

Maintain historical allocation and return records.

During employee exit, support a checklist of assigned assets requiring return.

Do not automatically deactivate or delete assets when an employee exits.

21\. TICKET FEEDBACK AND SATISFACTION
=====================================

After resolution or closure, allow employees to submit feedback.

Features:

*   Rating scale configurable by administrator.
    
*   Optional feedback comment.
    
*   Resolution satisfaction.
    
*   Service quality feedback.
    
*   Department-level satisfaction reporting.
    
*   Agent-level feedback where policy permits.
    
*   Prevent duplicate feedback.
    
*   Feedback modification policy.
    
*   Privacy controls.
    

Do not allow agents to alter employee feedback.

22\. DEPARTMENT DASHBOARDS
==========================

Implement real database-backed dashboards.

Employee dashboard
------------------

Display:

*   My open tickets.
    
*   My pending tickets.
    
*   My resolved tickets.
    
*   Recent updates.
    
*   Requests requiring my response.
    
*   Recently created tickets.
    
*   Ticket status distribution.
    

HR dashboard
------------

Display:

*   New HR tickets.
    
*   Unassigned HR tickets.
    
*   Assigned HR tickets.
    
*   In-progress HR tickets.
    
*   Waiting tickets.
    
*   Escalated tickets.
    
*   Overdue tickets.
    
*   Tickets by HR category.
    
*   First-response performance.
    
*   Resolution time.
    
*   SLA compliance.
    
*   Agent workload.
    

IT dashboard
------------

Display:

*   New IT tickets.
    
*   Critical incidents.
    
*   Unassigned tickets.
    
*   Hardware requests.
    
*   Software requests.
    
*   Security incidents.
    
*   Repair requests.
    
*   Assets under repair.
    
*   Assets awaiting return.
    
*   Overdue tickets.
    
*   SLA compliance.
    
*   Technician workload.
    

Finance dashboard
-----------------

Display:

*   New Finance tickets.
    
*   Payroll clarification tickets.
    
*   Reimbursement queries.
    
*   Tax queries.
    
*   Payment-status tickets.
    
*   Unassigned tickets.
    
*   Waiting tickets.
    
*   Escalated tickets.
    
*   SLA compliance.
    
*   Finance agent workload.
    

Do not expose confidential financial details in general ticket analytics.

Facilities dashboard
--------------------

Display:

*   New maintenance tickets.
    
*   Location-wise requests.
    
*   Pending work.
    
*   Assigned maintenance tasks.
    
*   Overdue tickets.
    
*   Resolution performance.
    

Super Admin dashboard
---------------------

Display authorized aggregated metrics:

*   Total tickets.
    
*   Tickets by department.
    
*   Tickets by category.
    
*   Tickets by priority.
    
*   Open versus closed.
    
*   Ticket backlog.
    
*   Escalation count.
    
*   SLA breaches.
    
*   Department performance.
    
*   Monthly trends.
    
*   Employee satisfaction.
    

All dashboard metrics must come from actual database records.

Apply date and department filters.

23\. REPORTS AND EXPORTS
========================

Implement reports for:

*   Ticket volume.
    
*   Department-wise ticket volume.
    
*   Category-wise ticket volume.
    
*   Priority distribution.
    
*   Ticket status distribution.
    
*   Open ticket backlog.
    
*   Average first response.
    
*   Average resolution time.
    
*   SLA compliance.
    
*   SLA breaches.
    
*   Escalation history.
    
*   Agent workload.
    
*   Reassignment history.
    
*   Reopened tickets.
    
*   Rejection reasons.
    
*   Employee satisfaction.
    
*   IT asset allocation.
    
*   Asset returns.
    
*   Repairs and replacements.
    

Support CSV exports for authorized roles.

Requirements:

*   Server-side filtering.
    
*   Authorization checks.
    
*   Pagination or safe large-export processing.
    
*   CSV formula injection protection.
    
*   No confidential data leakage.
    
*   Audit export actions.
    

24\. NOTIFICATIONS AND EMAIL
============================

Reuse the existing notification infrastructure and SMTP configuration.

Employee notifications:

*   Ticket created.
    
*   Ticket reference generated.
    
*   Ticket assigned, where appropriate.
    
*   Ticket status changed.
    
*   Agent response.
    
*   Clarification requested.
    
*   Approval required.
    
*   Approval completed.
    
*   Ticket escalated where appropriate.
    
*   Ticket resolved.
    
*   Ticket closed.
    
*   Ticket reopened.
    

Agent notifications:

*   New ticket.
    
*   Ticket assignment.
    
*   Reassignment.
    
*   Employee response.
    
*   SLA approaching.
    
*   SLA breached.
    
*   Escalation.
    
*   Approval task.
    
*   Reopened ticket.
    

Department administrator notifications:

*   Unassigned ticket.
    
*   Critical incident.
    
*   SLA breach.
    
*   Backlog threshold reached.
    
*   Escalation.
    

Prevent duplicate notification delivery.

Respect notification preferences and confidentiality.

Never include sensitive ticket content or restricted attachments in ordinary email notifications.

25\. CROSS-MODULE INTEGRATION
=============================

Stage 11 must integrate with all previous business modules.

Stage 3 — Leave
---------------

Support:

*   Leave policy clarification tickets.
    
*   Leave balance discrepancy tickets.
    
*   Leave application assistance.
    
*   Link to relevant leave request where authorized.
    

A ticket must not directly approve or reject leave.

Use the original Leave workflow.

Stage 4 — Attendance
--------------------

Support:

*   Attendance discrepancy tickets.
    
*   Regularization assistance.
    
*   Shift clarification.
    
*   Attendance policy questions.
    

A ticket must not directly modify attendance records.

Use the original Attendance workflow.

Stage 5 — Payroll
-----------------

Support:

*   Payslip clarification.
    
*   Payroll discrepancy investigation.
    
*   Tax clarification.
    
*   Salary deduction queries.
    

Do not expose Payroll records to unauthorized HR, IT, or ordinary service agents.

A ticket must not modify finalized payroll or initiate salary payment.

Stage 6 — Travel & Expenses
---------------------------

Support:

*   Travel claim clarification.
    
*   Reimbursement status.
    
*   Expense policy questions.
    
*   Missing receipt queries.
    

Actual claims and reimbursements must remain within the Stage 6 workflow.

Stage 7 — Performance
---------------------

Support:

*   Performance review process clarification.
    
*   Review access issues.
    
*   Development plan queries.
    

Do not expose confidential performance evaluations to unauthorized agents.

Stage 8 — Learning
------------------

Support:

*   Course access.
    
*   Learning platform issues.
    
*   Certificate questions.
    
*   Training assignment clarification.
    

Stage 9 — Engagement
--------------------

Support:

*   Recognition system questions.
    
*   Survey access issues.
    
*   Event registration problems.
    
*   Engagement platform assistance.
    

Protect anonymous survey responses.

Stage 10 — Organization
-----------------------

Use:

*   Employee ID.
    
*   Department.
    
*   Location.
    
*   Reporting manager.
    
*   Employment status.
    

Reuse existing employee references.

Do not duplicate employee records.

Integration principle
---------------------

Service Desk tickets are support records, not replacements for business transactions.

Every ticket should link to the original module record when appropriate and authorized.

Preserve the original module's permissions, workflow, and historical records.

26\. DATABASE AND DATA MODEL REQUIREMENTS
=========================================

Inspect the existing Prisma schema before creating models.

Potential conceptual entities:

*   ServiceTicket.
    
*   TicketCategory.
    
*   TicketSubcategory.
    
*   TicketAssignment.
    
*   TicketComment.
    
*   TicketInternalNote.
    
*   TicketAttachment.
    
*   TicketStatusHistory.
    
*   TicketPriority.
    
*   ServiceDepartment.
    
*   ServiceAgent.
    
*   ServiceCatalogItem.
    
*   TicketApproval.
    
*   TicketApprovalHistory.
    
*   TicketSLA.
    
*   TicketSLAPause.
    
*   TicketEscalation.
    
*   TicketFeedback.
    
*   KnowledgeBaseArticle.
    
*   KnowledgeBaseCategory.
    
*   KnowledgeBaseVersion.
    
*   ITAsset.
    
*   ITAssetAssignment.
    
*   ITAssetHistory.
    
*   ServiceDeskSettings.
    

These are conceptual suggestions only.

Reuse existing Employee, User, AuditLog, Notification, and file models.

Do not blindly create duplicate models.

Requirements:

*   Appropriate indexes.
    
*   Unique ticket references.
    
*   Referential integrity.
    
*   Employee ownership.
    
*   Department access.
    
*   Assignment integrity.
    
*   Status transition integrity.
    
*   Historical preservation.
    
*   Safe concurrent updates.
    
*   Duplicate submission protection.
    
*   Audit references.
    
*   Private attachment associations.
    

MongoDB and Prisma compatibility must be checked carefully.

Do not assume relational database transaction semantics.

Use the existing supported transaction and concurrency patterns.

27\. API AND SERVICE REQUIREMENTS
=================================

Implement APIs and services following existing project conventions.

Required capabilities:

### Employee APIs

*   Create ticket.
    
*   List own tickets.
    
*   Search own tickets.
    
*   Get ticket details.
    
*   Add employee-visible comment.
    
*   Upload attachment.
    
*   Respond to clarification.
    
*   Cancel eligible ticket.
    
*   Reopen eligible ticket.
    
*   Submit feedback.
    
*   Search knowledge base.
    
*   Retrieve service catalogue.
    

### Department APIs

*   List authorized department tickets.
    
*   Get authorized ticket details.
    
*   Assign ticket.
    
*   Reassign ticket.
    
*   Change priority.
    
*   Change status.
    
*   Add internal note.
    
*   Add employee-visible reply.
    
*   Request clarification.
    
*   Resolve ticket.
    
*   Reject ticket.
    
*   Escalate ticket.
    
*   Retrieve authorized department analytics.
    

### Administration APIs

*   Manage categories.
    
*   Manage subcategories.
    
*   Manage service catalogue.
    
*   Manage SLA settings.
    
*   Manage escalation settings.
    
*   Manage approval configuration.
    
*   Manage agents.
    
*   Manage knowledge base.
    
*   Manage IT assets.
    
*   Retrieve reports.
    
*   Export authorized reports.
    
*   Manage Service Desk settings.
    

Every endpoint must implement:

*   Authentication.
    
*   Server-side authorization.
    
*   CSRF protection for mutations.
    
*   Input validation.
    
*   Safe error handling.
    
*   Rate limiting where appropriate.
    
*   Pagination.
    
*   Audit logging.
    
*   Ownership checks.
    
*   Department checks.
    
*   Attachment authorization.
    
*   Concurrency validation.
    

Do not trust client-provided employee IDs, department roles, agent identities, or ownership claims.

28\. SECURITY AND PRIVACY
=========================

Mandatory security requirements:

*   Server-side RBAC.
    
*   Ticket ownership enforcement.
    
*   Department isolation.
    
*   Confidential HR ticket protection.
    
*   Confidential Finance ticket protection.
    
*   Restricted IT security incident access.
    
*   Internal-note privacy.
    
*   Attachment access authorization.
    
*   Sensitive field masking.
    
*   Safe error responses.
    
*   CSRF protection.
    
*   Rate limiting.
    
*   Input sanitization.
    
*   CSV injection protection.
    
*   Audit logging.
    
*   Session validation.
    
*   Demo data isolation.
    

Test direct API calls and manipulated IDs.

Never rely on frontend controls to enforce security.

Never expose sensitive ticket content in logs, notifications, exports, or error messages.

29\. USER EXPERIENCE AND NAVIGATION
===================================

Integrate with the existing Employee and Admin portals.

Suggested Employee navigation:

*   Service Desk Dashboard.
    
*   Create Request.
    
*   My Tickets.
    
*   Service Catalogue.
    
*   Knowledge Base.
    

Suggested Admin navigation:

*   Service Desk Overview.
    
*   HR Helpdesk.
    
*   IT Helpdesk.
    
*   Finance Helpdesk.
    
*   Facilities Helpdesk.
    
*   IT Asset Management.
    
*   Service Catalogue Management.
    
*   Ticket Categories.
    
*   Agent Management.
    
*   SLA and Escalation Settings.
    
*   Approval Configuration.
    
*   Knowledge Base Management.
    
*   Reports and Analytics.
    
*   Service Desk Settings.
    

Use the existing design system, shared components, layouts, toast provider, and responsive patterns.

Requirements:

*   Responsive desktop and mobile UI.
    
*   Functional forms.
    
*   Functional search.
    
*   Functional filters.
    
*   Functional pagination.
    
*   Functional tabs.
    
*   Loading states.
    
*   Empty states.
    
*   Error states.
    
*   Confirmation dialogs.
    
*   Clear ticket status indicators.
    
*   Accessible controls.
    

Every visible button and control must perform its advertised action.

No placeholder pages or decorative-only controls.

30\. SCHEDULED OPERATIONS
=========================

Identify existing scheduler or cron infrastructure.

Implement scheduled processing where required for:

*   SLA warnings.
    
*   SLA breach detection.
    
*   Automatic escalation.
    
*   Ticket reminders.
    
*   Pending approval reminders.
    
*   Future service availability.
    
*   Knowledge base expiry if configured.
    
*   Asset warranty reminders.
    

Requirements:

*   Idempotent execution.
    
*   Duplicate processing prevention.
    
*   Safe retries.
    
*   Execution logging.
    
*   Failure handling.
    
*   Time-zone-aware scheduling.
    
*   No dependence on a browser being open.
    

If scheduler infrastructure is missing, implement the necessary integration points and document the deployment requirement.

Do not claim scheduled jobs are operational until they are configured and verified.

31\. TESTING REQUIREMENTS
=========================

Write comprehensive automated tests.

Ticket creation
---------------

*   Valid submission.
    
*   Missing fields.
    
*   Invalid category.
    
*   Unauthorized department.
    
*   Duplicate submission.
    
*   Invalid attachment.
    
*   Rate limiting.
    

Employee privacy
----------------

*   Own ticket access.
    
*   Other employee ticket denial.
    
*   Internal note protection.
    
*   Attachment authorization.
    
*   Manipulated ticket ID denial.
    

HR Helpdesk
-----------

*   HR queue access.
    
*   HR assignment.
    
*   HR reassignment.
    
*   Confidential HR case restrictions.
    
*   HR workflow transitions.
    

IT Helpdesk
-----------

*   IT queue access.
    
*   Technician assignment.
    
*   Security incident restrictions.
    
*   Asset allocation.
    
*   Asset return.
    
*   Duplicate asset assignment prevention.
    
*   Repair workflow.
    

Finance Helpdesk
----------------

*   Finance queue access.
    
*   Payroll ticket authorization.
    
*   Reimbursement query handling.
    
*   Bank-detail privacy.
    
*   Financial transaction separation.
    
*   Finance role restrictions.
    

Facilities
----------

*   Ticket creation.
    
*   Location-based assignment.
    
*   Maintenance status transitions.
    

Workflow
--------

*   Valid transitions.
    
*   Invalid transitions.
    
*   Cancellation.
    
*   Reopening.
    
*   Rejection.
    
*   Escalation.
    
*   Concurrent status updates.
    

SLA
---

*   First-response calculation.
    
*   Resolution calculation.
    
*   Business hours.
    
*   Weekends.
    
*   Holidays.
    
*   Pause/resume.
    
*   SLA breach.
    
*   Escalation.
    
*   Duplicate scheduled execution.
    

Approvals
---------

*   Single-level approval.
    
*   Multi-level approval.
    
*   Rejection.
    
*   Self-approval prevention.
    
*   Unauthorized approval.
    
*   Delegation.
    

Conversations
-------------

*   Employee-visible comments.
    
*   Internal notes.
    
*   Attachment visibility.
    
*   Comment ownership.
    
*   Historical preservation.
    

Service catalogue and knowledge base
------------------------------------

*   Service retrieval.
    
*   Required field validation.
    
*   Eligibility.
    
*   Draft and published article access.
    
*   Restricted article access.
    

Roles
-----

Test:

*   EMPLOYEE.
    
*   MANAGER.
    
*   HR\_ADMIN.
    
*   IT\_ADMIN.
    
*   FINANCE\_ADMIN.
    
*   SUPER\_ADMIN.
    
*   DEMO\_VIEWER.
    

Regression
----------

Run regression tests for Stages 3–10.

Pay special attention to:

*   Existing employee authentication.
    
*   Leave and Attendance workflows.
    
*   Payroll isolation.
    
*   Travel reimbursement.
    
*   Performance privacy.
    
*   Learning access.
    
*   Engagement anonymity.
    
*   Organization relationships.
    
*   Dashboards and navigation.
    

Test classification
-------------------

Report separately:

1.  Unit tests.
    
2.  Mocked service/API tests.
    
3.  Live MongoDB integration tests.
    
4.  Browser/UI tests.
    
5.  Cross-module regression tests.
    

Do not describe mocked tests as live database integration.

32\. DATABASE SAFETY — STRICT RESTRICTIONS
==========================================

You may inspect and modify code and schema source files.

You are NOT authorized to:

*   Run prisma db push.
    
*   Run destructive migrations.
    
*   Reset databases.
    
*   Drop collections.
    
*   Delete existing records.
    
*   Seed databases.
    
*   Modify production data.
    
*   Execute real payroll or reimbursement transactions.
    
*   Modify production environment variables.
    
*   Perform bulk production updates.
    

You may:

*   Inspect existing schema.
    
*   Modify schema source files.
    
*   Run Prisma validation.
    
*   Generate Prisma Client.
    
*   Run isolated automated tests.
    
*   Use mocks.
    
*   Use isolated test databases where already configured and safe.
    
*   Run production build.
    
*   Perform read-only checks.
    

Do not weaken authentication, RBAC, CSRF, audit, or privacy controls to make tests pass.

Do not compromise existing modules.

33\. IMPLEMENTATION EXECUTION PLAN
==================================

Implement Stage 11 as one consolidated implementation.

Use this internal sequence:

1.  Inspect existing architecture and schema.
    
2.  Identify reusable infrastructure.
    
3.  Plan the shared Service Desk engine.
    
4.  Implement ticket models and services.
    
5.  Implement ticket lifecycle and status validation.
    
6.  Implement employee ticket creation and dashboard.
    
7.  Implement HR Helpdesk.
    
8.  Implement IT Helpdesk.
    
9.  Implement Finance Helpdesk.
    
10.  Implement Facilities Helpdesk.
    
11.  Implement assignment and department queues.
    
12.  Implement conversations and internal notes.
    
13.  Implement private attachments.
    
14.  Implement approvals.
    
15.  Implement priorities and SLA.
    
16.  Implement escalations.
    
17.  Implement service catalogue.
    
18.  Implement knowledge base.
    
19.  Implement IT asset management.
    
20.  Implement notifications.
    
21.  Implement dashboards and analytics.
    
22.  Implement reports and exports.
    
23.  Integrate Stages 3–10.
    
24.  Add comprehensive tests.
    
25.  Run Prisma validation.
    
26.  Generate Prisma Client.
    
27.  Run complete automated tests.
    
28.  Run production build.
    
29.  Produce implementation report.
    

Do not stop after implementing the shared engine. Complete all four department queues and their user interfaces.

34\. FINAL ACCEPTANCE CRITERIA
==============================

Stage 11 is complete only when:

*   Employees can submit and track tickets.
    
*   HR has a fully functional independent queue.
    
*   IT has a fully functional independent queue.
    
*   Finance has a fully functional independent queue.
    
*   Facilities has a fully functional independent queue.
    
*   Tickets can be assigned and reassigned.
    
*   Ticket lifecycle is validated.
    
*   Priority management works.
    
*   SLA tracking works.
    
*   Escalation works.
    
*   Approval workflows work.
    
*   Internal notes remain private.
    
*   Attachments are privately stored and authorized.
    
*   Service catalogue works.
    
*   Knowledge base works.
    
*   IT asset management works.
    
*   Ticket feedback works.
    
*   Department dashboards show real data.
    
*   Super Admin analytics work.
    
*   Reports and exports work securely.
    
*   Notifications use existing infrastructure.
    
*   All seven roles are enforced server-side.
    
*   Confidential HR, IT, and Finance records are protected.
    
*   Demo Viewer is isolated.
    
*   All previous modules continue working.
    
*   Tests pass.
    
*   Prisma validation passes.
    
*   Prisma Client generation passes.
    
*   Production build passes.
    

35\. MANDATORY FINAL IMPLEMENTATION REPORT
==========================================

At completion, provide a detailed report containing:

1.  Overall implementation status.
    
2.  Existing architecture inspected.
    
3.  Existing models reused.
    
4.  New models created and why.
    
5.  Schema changes.
    
6.  Files created.
    
7.  Files modified.
    
8.  API endpoints.
    
9.  Employee portal pages.
    
10.  HR Helpdesk implementation.
    
11.  IT Helpdesk implementation.
    
12.  Finance Helpdesk implementation.
    
13.  Facilities implementation.
    
14.  Ticket lifecycle.
    
15.  Assignment and agent management.
    
16.  SLA implementation.
    
17.  Escalation implementation.
    
18.  Approval workflows.
    
19.  Internal notes and privacy.
    
20.  Attachment implementation.
    
21.  Service catalogue.
    
22.  Knowledge base.
    
23.  IT asset management.
    
24.  Dashboards and reports.
    
25.  Notifications.
    
26.  Cross-module integration.
    
27.  Role and security verification.
    
28.  Test counts and classifications.
    
29.  Prisma validation result.
    
30.  Prisma Client generation result.
    
31.  Production build result.
    
32.  Known limitations.
    
33.  Scheduler configuration requirements.
    
34.  Live database integration status.
    
35.  Remaining security risks.
    
36.  Production deployment prerequisites.
    
37.  Explicit confirmation that no unauthorized DB push, migration, reset, seed, or production write occurred.
    

For every requirement, classify:

*   COMPLETE.
    
*   PARTIAL.
    
*   NOT IMPLEMENTED.
    
*   BLOCKED.
    
*   NOT VERIFIED.
    

Do not claim production readiness merely because mocked tests pass.

If something is incomplete, report it honestly.

FINAL INSTRUCTION
=================

Implement the complete Stage 11 Service Desk Management System in the existing Employee Portal.

Use one shared Service Desk engine with independent HR, IT, Finance, and Facilities queues.

Prioritize:

*   Correct business workflows.
    
*   Strict role separation.
    
*   Confidentiality.
    
*   Ticket ownership.
    
*   Historical integrity.
    
*   SLA correctness.
    
*   Secure attachments.
    
*   Reliable notifications.
    
*   Cross-module integration.
    
*   Maintainable architecture.
    
*   Comprehensive testing.
    

Preserve all previous stages.

Do not create seed data as part of this implementation.

Do not run database deployment, migrations, resets, destructive operations, or production writes without my explicit approval.

Do not stop at a partial implementation or a UI-only result. Complete the backend, APIs, user interfaces, security, tests, and report all remaining limitations honestly.