Stage 7 — Performance Management
================================

Complete Functional Specification and Implementation Requirements
-----------------------------------------------------------------

**Project:** Employee Portal / HRMS**Stage:** 7**Module:** Performance Management**Status:** Implementation specification**Application stack:** Next.js 16 App Router, JavaScript, MongoDB Atlas, Prisma ORM v6

1\. Purpose and Scope
=====================

The Performance Management module manages employee goals, performance reviews, feedback, ratings and development actions throughout a defined review cycle.

It must support a complete workflow from creating a review cycle and setting goals to employee self-assessment, manager evaluation, finalization and historical reporting.

This is a module within the existing Employee Portal. It must reuse the existing authentication, sessions, RBAC, audit logging, notifications, design system, portal layouts and shared services.

Do not create a separate application, authentication system or duplicate infrastructure.

1.1 Core Outcomes
-----------------

The completed module must allow the organization to:

*   Define review cycles and their timelines.
    
*   Configure performance criteria and rating scales.
    
*   Set, assign and approve employee goals.
    
*   Track measurable targets and progress.
    
*   Collect employee self-assessments.
    
*   Collect manager evaluations and feedback.
    
*   Support review discussions and acknowledgement.
    
*   Finalize and retain performance review records.
    
*   Create development plans and follow-up actions.
    
*   View role-authorized performance dashboards and reports.
    

1.2 Scope Boundaries
--------------------

This module is for performance planning, assessment and development.

Do not automatically connect performance ratings to salary increases, bonuses, payroll changes, promotions, termination or disciplinary action. Those are separate decisions and must not be triggered by a rating unless a future, explicitly approved workflow defines the integration.

Do not introduce additional business modules.

2\. Existing Application Architecture and Constraints
=====================================================

Use the existing project architecture and inspect the actual code before implementation.

*   Next.js 16 App Router.
    
*   JavaScript only; do not introduce TypeScript.
    
*   MongoDB Atlas.
    
*   Prisma ORM v6.
    
*   Existing authentication and portal\_session session system.
    
*   Existing server-side RBAC and permission helpers.
    
*   Existing CSRF protection, rate limiting and validation patterns.
    
*   Existing audit logging and notification services.
    
*   Existing shared UI components, theme, shell, navigation and layouts.
    
*   Existing employee, manager and admin portal routes.
    

2.1 Preserve Existing Functionality
-----------------------------------

Do not break or rewrite:

*   Foundation and authentication.
    
*   Design System.
    
*   Leave Management.
    
*   Attendance Management.
    
*   Payroll Management.
    
*   Travel & Expenses Management.
    

Reuse existing employee, department, designation, manager and reporting-hierarchy relationships. Do not create duplicate employee or organization records.

2.2 Database Safety
-------------------

Do not run:

*   prisma db push.
    
*   Database migrations against any environment.
    
*   Database reset, truncate or destructive commands.
    
*   Seed scripts or demo-data creation.
    
*   Production writes or real performance-cycle launches.
    

Schema changes may be made in code and validated, but database deployment requires separate explicit approval.

3\. Roles and Access Control
============================

All permissions must be enforced on the server. Hiding a button or menu item is not authorization.

3.1 EMPLOYEE
------------

Employees can:

*   View their own performance cycles and review deadlines.
    
*   View their assigned goals.
    
*   Create draft goals where the cycle permits employee-created goals.
    
*   Submit goals for manager approval.
    
*   Update progress and add evidence or comments while permitted.
    
*   Complete self-assessments.
    
*   View manager feedback when released.
    
*   Participate in review discussions.
    
*   Acknowledge a completed review.
    
*   View their own finalized review history.
    
*   View their own development plan and action items.
    

Employees must not:

*   View another employee's private review or ratings.
    
*   Change manager ratings.
    
*   Change a finalized review.
    
*   Change review-cycle configuration.
    
*   Approve their own goals or review.
    
*   View confidential HR calibration notes or restricted management comments.
    

3.2 MANAGER
-----------

Managers can:

*   View performance information only for their currently authorized direct reports, subject to configured access.
    
*   Create or propose goals for direct reports.
    
*   Review, approve, reject or request changes to goals.
    
*   Monitor goal progress.
    
*   Review submitted self-assessments.
    
*   Submit manager evaluations.
    
*   Provide evidence-based feedback.
    
*   Conduct and record review discussions.
    
*   Return an assessment for correction where permitted.
    
*   View team-level performance summaries and pending actions.
    
*   Create or agree development actions with employees.
    

Managers must not:

*   View employees outside their authorized reporting scope.
    
*   Evaluate themselves.
    
*   Approve their own review.
    
*   Change a finalized review without an authorized correction workflow.
    
*   View HR-restricted calibration notes unless explicitly authorized.
    

Manager access must use the current reporting hierarchy, not a stale manager ID supplied by the browser.

3.3 HR\_ADMIN
-------------

HR Admin can:

*   Create and configure performance cycles.
    
*   Configure review templates, competencies and rating scales.
    
*   Define review eligibility and participant groups.
    
*   Monitor cycle progress across the organization.
    
*   View and administer performance records within HR permissions.
    
*   Manage review deadlines and workflow settings.
    
*   Reopen or correct reviews through an auditable, permission-controlled process.
    
*   Generate authorized organization-level reports.
    
*   Manage performance development frameworks.
    

HR Admin access must not automatically grant access to payroll, salary, bank, tax or other restricted financial information.

3.4 FINANCE\_ADMIN
------------------

No Performance Management access by default. Finance Admin must not receive performance information merely because the role has finance privileges.

3.5 IT\_ADMIN
-------------

No Performance Management access by default, except explicitly authorized technical administration that does not expose employee review content.

3.6 SUPER\_ADMIN
----------------

Full administrative access, subject to audit logging and security controls.

Super Admin access must not bypass the need to record sensitive changes.

3.7 DEMO\_VIEWER
----------------

If the existing isolated Demo Viewer is available, it may view only seeded demonstration performance data in read-only mode.

It must never access real employee records or perform mutations. Do not implement or seed the Demo Viewer as part of this module unless the separate Demo Viewer workstream explicitly authorizes it.

4\. Review Cycle Management
===========================

HR Admin must be able to create and manage performance review cycles.

4.1 Cycle Configuration
-----------------------

A review cycle should support:

*   Cycle name.
    
*   Description and purpose.
    
*   Review period start and end dates.
    
*   Cycle type: quarterly, half-yearly, annual or configurable custom period.
    
*   Goal-setting start and deadline.
    
*   Goal-progress update deadline.
    
*   Self-assessment start and deadline.
    
*   Manager-review start and deadline.
    
*   Review discussion window.
    
*   Employee acknowledgement deadline.
    
*   Finalization date or controlled finalization window.
    
*   Applicable departments, locations, designations, grades or employee groups.
    
*   Included employee population.
    
*   Review template.
    
*   Rating scale.
    
*   Cycle status.
    

Cycle statuses should be explicit and validated by the backend, for example:

DRAFT → SCHEDULED → ACTIVE → REVIEW\_IN\_PROGRESS → COMPLETED → ARCHIVED

Use only transitions that make sense for the actual implementation. Do not allow arbitrary status changes from the browser.

4.2 Cycle Safeguards
--------------------

*   Validate start and end dates.
    
*   Validate phase deadlines against the cycle period.
    
*   Prevent accidental overlapping cycles for the same employee and review period unless HR explicitly permits them.
    
*   Snapshot relevant cycle configuration when a cycle is launched so later template changes do not silently alter historical reviews.
    
*   Do not silently add or remove participants after a cycle has started.
    
*   Record participant inclusion and exclusion reasons.
    
*   Identify employees without an assigned manager.
    
*   Do not automatically launch a cycle merely because it was created.
    

4.3 Participant Management
--------------------------

HR Admin must be able to:

*   Preview eligible employees.
    
*   Review who will be included.
    
*   Exclude an employee with a recorded reason where policy permits.
    
*   Add an eligible employee through an authorized, audited action.
    
*   Identify employees without assigned managers.
    
*   Identify employees who joined partway through the review period.
    
*   Handle employees who transfer departments or managers during a cycle.
    

Define and document how reporting relationships are determined for a cycle. Do not assume the current manager was responsible for the entire review period. Where a manager changed during the period, HR must be able to identify the appropriate reviewer and record the basis for that assignment.

5\. Goal and Objective Management
=================================

Goals must be measurable, understandable and linked to a review cycle.

5.1 Goal Fields
---------------

A goal should support:

*   Goal title.
    
*   Detailed description.
    
*   Business purpose or expected outcome.
    
*   Review cycle.
    
*   Employee.
    
*   Goal owner.
    
*   Goal category.
    
*   Measurement method.
    
*   Baseline value, where applicable.
    
*   Target value, where applicable.
    
*   Unit of measurement.
    
*   Start date.
    
*   Due date.
    
*   Priority.
    
*   Weight or contribution percentage, if enabled by the review template.
    
*   Evidence or supporting attachments, if supported.
    
*   Progress percentage or measurable actual value.
    
*   Status.
    
*   Manager comments.
    
*   Approval history.
    

5.2 Goal Categories
-------------------

Support configurable categories such as:

*   Business or operational objectives.
    
*   Project delivery.
    
*   Quality and productivity.
    
*   Customer or stakeholder outcomes.
    
*   Learning and skill development.
    
*   Teamwork and collaboration.
    
*   Process improvement.
    
*   Other organization-defined categories.
    

HR Admin should be able to configure categories without code changes.

5.3 Goal Creation and Approval
------------------------------

Support the following workflow:

1.  Manager or employee creates a goal, depending on cycle settings.
    
2.  Goal is saved as a draft.
    
3.  Employee or manager submits it for review.
    
4.  Authorized manager reviews the goal.
    
5.  Manager approves, rejects or requests changes with a comment.
    
6.  Employee and manager can view the decision and history.
    
7.  Approved goals become active for progress tracking.
    

Employees must not approve their own goals.

A manager must not approve their own goal. Where a manager is also an employee in the cycle, route their goals to their own authorized manager or an HR-designated reviewer.

5.4 Goal Weighting
------------------

If weighted goals are enabled:

*   The review template must define whether weights are mandatory.
    
*   The total weight for a review must follow the configured rule, normally 100%.
    
*   The backend must validate the total.
    
*   The UI must show the current total and remaining weight.
    
*   Do not silently normalize invalid weights.
    
*   Store the applied weights with the review snapshot.
    

Do not require weights if the selected review template uses an unweighted assessment model.

5.5 Progress Updates
--------------------

Employees and authorized managers can update progress according to cycle rules.

Support:

*   Progress percentage, if applicable.
    
*   Actual measured value.
    
*   Update date.
    
*   Progress note.
    
*   Evidence attachment, if enabled.
    
*   Blockers or risks.
    
*   Manager feedback.
    

Validate numeric ranges, measurement units and due dates.

Maintain progress history. Do not overwrite prior updates without retaining an audit trail.

5.6 Goal Status
---------------

Use clear statuses such as:

*   DRAFT
    
*   SUBMITTED
    
*   CHANGES\_REQUESTED
    
*   APPROVED
    
*   IN\_PROGRESS
    
*   COMPLETED
    
*   CANCELLED
    

The backend must enforce valid transitions.

6\. Competencies and Performance Criteria
=========================================

HR Admin must be able to configure performance competencies and criteria used in reviews.

Examples may include:

*   Communication.
    
*   Collaboration.
    
*   Problem-solving.
    
*   Ownership and accountability.
    
*   Quality of work.
    
*   Role-specific technical capability.
    
*   Leadership, where applicable.
    
*   Customer or stakeholder orientation.
    

Each competency should support:

*   Name.
    
*   Description.
    
*   Category.
    
*   Applicable role, grade or employee group, if configured.
    
*   Behavioral indicators or evaluation guidance.
    
*   Active/inactive status.
    
*   Effective dates where needed.
    

Do not hardcode one universal competency list for every job. Allow HR to configure role-appropriate criteria.

7\. Rating Scale and Scoring
============================

HR Admin must be able to configure a rating scale for a review cycle or template.

For example, an organization might use a five-level scale:

1.  Significantly below expectations.
    
2.  Partially meets expectations.
    
3.  Meets expectations.
    
4.  Exceeds expectations.
    
5.  Significantly exceeds expectations.
    

These are example labels only. Do not treat them as mandatory company policy.

7.1 Rating Configuration
------------------------

Support:

*   Numeric or ordered rating value.
    
*   Display label.
    
*   Description.
    
*   Behavioral definition.
    
*   Display order.
    
*   Active status.
    

Validate that rating values are unique and ordered where required.

7.2 Scoring Rules
-----------------

*   Store individual goal and competency ratings.
    
*   If weighted scoring is enabled, calculate the result on the server.
    
*   Validate weights and missing ratings.
    
*   Define rounding rules explicitly.
    
*   Do not allow a browser-submitted overall score to override server calculations.
    
*   Preserve the underlying component ratings and calculation inputs.
    
*   Clearly distinguish a calculated score from a manager's qualitative assessment.
    
*   Do not create an overall rating when required inputs are missing.
    

The organization must be able to use a qualitative review without a numeric overall score if its configured template requires that.

8\. Employee Self-Assessment
============================

Employees must be able to complete a self-assessment during the configured review phase.

Support:

*   Review of assigned goals.
    
*   Goal outcome and achievement summary.
    
*   Employee comments for each goal.
    
*   Self-rating where enabled.
    
*   Competency self-assessment where enabled.
    
*   Key achievements.
    
*   Challenges and blockers.
    
*   Learning and development needs.
    
*   Supporting evidence or attachments where enabled.
    
*   Overall employee comments.
    

The employee must be able to save a draft and return later before submission.

After submission:

*   Record submission timestamp.
    
*   Record the version or snapshot submitted.
    
*   Notify the authorized manager.
    
*   Prevent silent changes to the submitted assessment.
    
*   Permit resubmission only through a valid return-for-correction workflow or authorized reopening.
    

Employees must not be able to edit manager-only fields.

9\. Manager Evaluation
======================

Managers must be able to evaluate their authorized direct reports.

Support:

*   Review of employee goals and progress history.
    
*   Review of employee self-assessment.
    
*   Goal achievement assessment.
    
*   Competency assessment.
    
*   Manager ratings where configured.
    
*   Evidence-based comments.
    
*   Strengths.
    
*   Areas for improvement.
    
*   Key achievements.
    
*   Development recommendations.
    
*   Overall manager assessment.
    

9.1 Manager Evaluation Safeguards
---------------------------------

*   Verify the manager's current authorization server-side.
    
*   Prevent self-evaluation.
    
*   Prevent evaluation of unauthorized employees.
    
*   Validate required ratings and comments.
    
*   Record evaluator identity and timestamps.
    
*   Prevent silent changes after submission.
    
*   Support return for correction where configured.
    
*   Keep HR-only notes separate from employee-visible comments.
    
*   Do not expose confidential manager or HR notes to employees unless explicitly released.
    

If the employee's manager changed during the review period, use the cycle's assigned reviewer and preserve the assignment history.

10\. Review Discussion and Feedback
===================================

The system should support a structured review discussion between employee and manager.

Support:

*   Discussion date.
    
*   Discussion status.
    
*   Meeting notes.
    
*   Employee comments.
    
*   Manager comments.
    
*   Agreed achievements.
    
*   Agreed improvement areas.
    
*   Development actions.
    
*   Follow-up date.
    
*   Participants, where applicable.
    

Do not implement recording or automatic transcription of meetings.

Clearly distinguish private manager/HR notes from discussion notes intended to be visible to the employee.

11\. Review Finalization and Acknowledgement
============================================

A review should not become final merely because a manager opens or saves it.

A configurable finalization workflow should include:

1.  Employee self-assessment submitted, if required.
    
2.  Manager evaluation submitted.
    
3.  Required ratings and comments validated.
    
4.  Review discussion completed or explicitly waived by an authorized role.
    
5.  HR review or approval, if required by the cycle.
    
6.  Review finalized by an authorized person.
    
7.  Employee notified.
    
8.  Employee acknowledgement recorded.
    

11.1 Acknowledgement
--------------------

Employee acknowledgement confirms that the review was shared or discussed. It must not be interpreted as agreement with the rating.

Allow the employee to:

*   Acknowledge the review.
    
*   Add an acknowledgement comment.
    
*   Record that they disagree, if the organization enables this option.
    
*   Submit a review comment or appeal request if configured.
    

Do not allow an employee acknowledgement to modify the manager's rating.

11.2 Finalized Review Integrity
-------------------------------

*   Finalized reviews must be immutable through ordinary edit endpoints.
    
*   Corrections must use an authorized, audited correction or reopening process.
    
*   Preserve the original finalized version and the reason for any correction.
    
*   Record who authorized the change and when.
    
*   Retain historical versions.
    
*   Do not delete finalized performance records through ordinary UI actions.
    

12\. Development and Improvement Plans
======================================

The module should support employee development actions based on review outcomes.

A development plan may include:

*   Development objective.
    
*   Skill or competency to improve.
    
*   Action description.
    
*   Training or learning recommendation.
    
*   Responsible person.
    
*   Target date.
    
*   Priority.
    
*   Progress status.
    
*   Employee comments.
    
*   Manager comments.
    
*   Completion evidence, if applicable.
    

Development plan statuses may include:

*   NOT\_STARTED
    
*   IN\_PROGRESS
    
*   COMPLETED
    
*   ON\_HOLD
    
*   CANCELLED
    

Employees and managers should be able to track actions according to permissions.

Where practical, a development recommendation may link to the existing Learning Management module in Stage 8. Do not create a duplicate training system in Stage 7. If Stage 8 is not yet available, retain the recommendation as a development action without a broken link.

13\. Notifications
==================

Reuse the existing notification service.

Generate appropriate notifications for:

*   New review cycle assignment.
    
*   Goal submission.
    
*   Goal approval, rejection or changes requested.
    
*   Goal due dates and reminders.
    
*   Progress update requests.
    
*   Self-assessment opening and deadlines.
    
*   Self-assessment submission.
    
*   Manager evaluation pending.
    
*   Review returned for correction.
    
*   Review discussion scheduled or updated.
    
*   Review finalized.
    
*   Employee acknowledgement pending.
    
*   Development action due dates.
    

Notifications must not disclose confidential ratings or private review comments to unauthorized recipients.

Avoid duplicate notifications when an action is retried.

14\. Dashboards and User Experience
===================================

Implement functional pages using the existing portal shell, theme, navigation and shared components.

Do not create a separate design system.

14.1 Employee Portal
--------------------

Suggested route:

/employee/performance

The employee dashboard should show:

*   Current review cycle.
    
*   Review stage and deadlines.
    
*   Assigned goals.
    
*   Goal progress.
    
*   Goals awaiting approval.
    
*   Self-assessment status.
    
*   Manager feedback released to the employee.
    
*   Upcoming review discussion.
    
*   Finalized review history.
    
*   Development actions.
    

Provide usable empty, loading, success, error and confirmation states.

14.2 Manager Experience
-----------------------

Suggested route:

/employee/team-performance

The manager dashboard should show:

*   Current authorized team members.
    
*   Goals awaiting review.
    
*   Employee progress updates.
    
*   Self-assessments awaiting evaluation.
    
*   Manager evaluations in progress.
    
*   Reviews awaiting discussion.
    
*   Reviews awaiting acknowledgement.
    
*   Overdue actions.
    
*   Team-level summaries.
    

Only show employees within the manager's authorized reporting scope.

14.3 HR Admin Experience
------------------------

Suggested route:

/admin/performance

The HR dashboard should show:

*   Review cycles.
    
*   Cycle status and progress.
    
*   Eligible and included employees.
    
*   Completion percentages.
    
*   Pending self-assessments.
    
*   Pending manager evaluations.
    
*   Pending HR actions.
    
*   Overdue reviews.
    
*   Employees without assigned reviewers.
    
*   Review templates and rating scales.
    
*   Competencies and goal categories.
    
*   Authorized reports.
    

14.4 Navigation and Dashboard Integration
-----------------------------------------

Add Performance Management to the existing navigation for authorized roles.

Verify:

*   Role-appropriate menu visibility.
    
*   Correct landing pages.
    
*   Breadcrumbs and navigation.
    
*   Responsive behavior.
    
*   No dead links or placeholder controls.
    
*   No access granted merely by displaying a menu item.
    

15\. Reports and Exports
========================

Provide role-authorized reports, including:

*   Review-cycle completion.
    
*   Self-assessment completion.
    
*   Manager evaluation completion.
    
*   Pending and overdue reviews.
    
*   Goal status and progress.
    
*   Goal achievement summaries.
    
*   Competency summaries.
    
*   Rating distribution, if numeric ratings are enabled.
    
*   Department-level summaries.
    
*   Development-plan progress.
    

15.1 Report Safeguards
----------------------

*   Apply server-side authorization and data scoping.
    
*   Managers see only authorized team data.
    
*   Employees see only their own records.
    
*   HR Admin sees only information permitted by HR permissions.
    
*   Do not expose confidential notes in exports.
    
*   Support date, cycle, department and status filters where appropriate.
    
*   Use pagination for large datasets.
    
*   Protect CSV exports against spreadsheet formula injection.
    
*   Ensure exported totals and summaries match the underlying records.
    

Do not expose organization-wide individual ratings to roles that are not authorized to see them.

16\. Audit History
==================

Use the existing audit service.

Record important actions, including:

*   Cycle creation and configuration changes.
    
*   Participant inclusion or exclusion.
    
*   Reviewer assignment or reassignment.
    
*   Goal creation, submission, approval and changes.
    
*   Progress updates.
    
*   Self-assessment submission.
    
*   Manager evaluation submission.
    
*   Rating changes before finalization.
    
*   Review discussion updates.
    
*   Review finalization.
    
*   Employee acknowledgement or disagreement.
    
*   Reopening and correction of finalized reviews.
    
*   Development-plan changes.
    
*   Report exports where required by the existing audit policy.
    

Audit records should identify:

*   Actor.
    
*   Action.
    
*   Relevant record.
    
*   Timestamp.
    
*   Relevant before/after values where appropriate.
    
*   Reason or comment where required.
    

Do not store unnecessary sensitive content in audit metadata. Do not allow ordinary users to edit or delete audit records.

17\. Suggested Data Model
=========================

Inspect the existing Prisma schema and reuse existing models wherever appropriate. Do not create duplicate employee, department, user or notification models.

The following are conceptual entities. Adapt names and relations to the existing schema and Prisma/MongoDB conventions.

Potential models:

*   PerformanceCycle
    
*   PerformanceCycleParticipant
    
*   PerformanceReviewTemplate
    
*   PerformanceTemplateSection
    
*   PerformanceCompetency
    
*   PerformanceRatingScale
    
*   PerformanceRatingLevel
    
*   PerformanceGoal
    
*   PerformanceGoalProgress
    
*   PerformanceGoalApproval
    
*   PerformanceSelfAssessment
    
*   PerformanceManagerEvaluation
    
*   PerformanceEvaluationItem
    
*   PerformanceReviewDiscussion
    
*   PerformanceReview
    
*   PerformanceReviewVersion
    
*   PerformanceAcknowledgement
    
*   PerformanceDevelopmentPlan
    
*   PerformanceDevelopmentAction
    

Use enums or validated status fields for lifecycle states.

17.1 Data Integrity Requirements
--------------------------------

*   Link records to the correct employee and cycle.
    
*   Prevent duplicate participant/review records for the same employee and cycle.
    
*   Validate goal ownership.
    
*   Validate reviewer assignment.
    
*   Preserve historical template and rating-scale versions.
    
*   Use server-side calculations for scores.
    
*   Preserve progress and approval history.
    
*   Add indexes for common employee, cycle, manager, department and status queries.
    
*   Use transactions or safe conditional updates for multi-record workflow operations.
    
*   Use optimistic concurrency or equivalent protections for simultaneous updates.
    
*   Avoid unbounded embedded arrays for growing histories.
    
*   Follow MongoDB and Prisma v6 relation and transaction limitations.
    

Do not assume that a relational-style transaction is available in every environment. Verify the configured MongoDB deployment supports the required transaction behavior and fail safely if it does not.

18\. API and Service Requirements
=================================

Follow existing project conventions and route structure.

Provide server-side operations for:

*   Performance cycle CRUD and controlled status transitions.
    
*   Cycle participant preview and management.
    
*   Template and competency configuration.
    
*   Rating-scale configuration.
    
*   Goal CRUD and submission.
    
*   Goal approval, rejection and return for changes.
    
*   Goal progress updates and history.
    
*   Employee self-assessment save and submission.
    
*   Manager evaluation save and submission.
    
*   Review discussion updates.
    
*   Review finalization.
    
*   Employee acknowledgement or disagreement.
    
*   Development-plan and action management.
    
*   Dashboard summaries.
    
*   Reports and CSV exports.
    

Every endpoint must:

*   Require authentication.
    
*   Enforce role and record-level authorization.
    
*   Validate input on the server.
    
*   Validate lifecycle transitions.
    
*   Prevent unauthorized ID-based access.
    
*   Use safe response shapes.
    
*   Avoid leaking private notes or restricted employee data.
    
*   Apply CSRF protection to state-changing operations.
    
*   Apply rate limiting where appropriate.
    
*   Record required audit events.
    
*   Trigger notifications safely and without duplicates.
    

Never trust employee IDs, manager IDs, ratings, calculated scores, permissions or review statuses supplied by the client.

19\. File and Attachment Security
=================================

If goal evidence or review attachments are supported:

*   Reuse the existing private file storage abstraction.
    
*   Validate file signatures, allowed types and file sizes.
    
*   Store files privately.
    
*   Do not expose public URLs.
    
*   Authorize every file access on the server.
    
*   Enforce employee, manager and HR access boundaries.
    
*   Record relevant upload and access events.
    
*   Fail safely when production storage is not configured.
    
*   Do not rely on Vercel ephemeral disk as persistent storage.
    

Do not add attachment functionality unless it can be secured end-to-end. If not implemented, report it clearly rather than presenting a non-functional upload control.

20\. Testing Requirements
=========================

Create or extend tests for:

Authentication and Authorization
--------------------------------

*   Unauthenticated access.
    
*   All six actual roles.
    
*   Employee own-record access.
    
*   Employee cross-record denial.
    
*   Manager direct-report access.
    
*   Manager access to unrelated employees denied.
    
*   Manager self-evaluation denied.
    
*   HR permissions.
    
*   Finance and IT access denied by default.
    
*   Super Admin authorized access.
    
*   Demo Viewer read-only and isolated, if already implemented.
    

Review Cycles
-------------

*   Valid cycle creation.
    
*   Invalid dates and deadlines.
    
*   Invalid status transitions.
    
*   Duplicate participants.
    
*   Eligibility and exclusion handling.
    
*   Manager reassignment.
    
*   Cycle configuration snapshot behavior.
    

Goals
-----

*   Goal creation and submission.
    
*   Goal approval and rejection.
    
*   Changes requested and resubmission.
    
*   Weight validation.
    
*   Progress validation.
    
*   Progress history.
    
*   Invalid ownership and unauthorized updates.
    
*   Concurrent updates.
    

Assessments and Reviews
-----------------------

*   Draft save and submission.
    
*   Required fields and ratings.
    
*   Manager evaluation.
    
*   Self-evaluation prevention.
    
*   Review discussion.
    
*   Finalization conditions.
    
*   Employee acknowledgement and disagreement.
    
*   Finalized review immutability.
    
*   Authorized reopening and version history.
    

Development Plans and Reporting
-------------------------------

*   Development action creation and updates.
    
*   Role-scoped dashboards.
    
*   Report filters and totals.
    
*   CSV formula injection.
    
*   Restricted data exclusion.
    

Cross-Module Regression
-----------------------

*   Authentication and sessions.
    
*   Leave Management.
    
*   Attendance Management.
    
*   Payroll Management.
    
*   Travel & Expenses.
    

Clearly distinguish unit tests, mocked tests, real MongoDB integration tests and UI/end-to-end tests. Never report mocked tests as proof of live database behavior.

Do not remove or weaken tests to make the suite pass.

21\. Implementation Quality Requirements
========================================

*   Follow existing naming, folder and service conventions.
    
*   Keep business logic in services, not duplicated across route handlers.
    
*   Avoid oversized components and duplicated permission logic.
    
*   Use shared validation and response helpers.
    
*   Use safe database projections/selects.
    
*   Avoid exposing internal errors or stack traces to clients.
    
*   Ensure loading, empty, validation, success and error states.
    
*   Ensure responsive employee, manager and admin interfaces.
    
*   Keep accessibility and keyboard interaction in mind.
    
*   Do not introduce fake data into production paths.
    
*   Do not leave major screens as placeholders.
    
*   Do not silently change existing modules.
    

22\. Stage 7 Completion Criteria
================================

Stage 7 is not complete merely because the schema, API routes or dashboard pages exist.

It is complete only when:

1.  HR Admin can configure and manage review cycles.
    
2.  Eligible employees are assigned correctly.
    
3.  Employees and managers can create and approve goals through the configured workflow.
    
4.  Goal progress and history are retained.
    
5.  Employees can submit self-assessments.
    
6.  Managers can evaluate only authorized employees.
    
7.  Ratings and scores follow configured rules.
    
8.  Review discussions and feedback work.
    
9.  Reviews can be finalized and acknowledged securely.
    
10.  Finalized reviews retain immutable history.
    
11.  Development plans and actions work.
    
12.  Dashboards show real, role-authorized data.
    
13.  Reports and exports work securely.
    
14.  Notifications and audit logging work.
    
15.  All role and record-level permissions are enforced server-side.
    
16.  Tests cover critical workflows and security boundaries.
    
17.  Prisma schema validation, client generation and production build succeed.
    
18.  No database deployment or destructive operation has been performed without approval.
    
19.  No major placeholder pages or non-functional controls remain.
    

If any requirement is incomplete, report it explicitly. Do not label the module fully complete.

23\. Final Implementation Report
================================

At the end of implementation, provide a structured report containing:

1.  Architecture inspected and reused.
    
2.  Models and enums created or changed.
    
3.  APIs and services implemented.
    
4.  Employee UI completed.
    
5.  Manager UI completed.
    
6.  HR Admin UI completed.
    
7.  Role and record-level permissions.
    
8.  Review-cycle workflow.
    
9.  Goal-setting and progress workflow.
    
10.  Self-assessment and manager-evaluation workflow.
    
11.  Rating and scoring behavior.
    
12.  Review finalization and acknowledgement.
    
13.  Development plans.
    
14.  Notifications and audit logging.
    
15.  Reports and exports.
    
16.  File/attachment handling, if implemented.
    
17.  Tests executed with exact pass/fail counts.
    
18.  Mocked versus live database test distinction.
    
19.  Prisma validation result.
    
20.  Prisma Client generation result.
    
21.  Production build result.
    
22.  Remaining gaps and reasons.
    
23.  Database changes requiring future approval.
    
24.  Deployment prerequisites.
    

Do not claim features are implemented unless they exist and have been verified.

24\. Final Instruction
======================

Implement the complete Stage 7 Performance Management module inside the existing Employee Portal.

Prioritize correct workflows, data integrity, privacy, role-based access and maintainability over superficial UI completion.

Do not weaken security, bypass validation, invent company policies, create duplicate infrastructure or modify unrelated modules.

The expected result is a usable, secure and auditable Performance Management module that integrates with the existing Employee Portal and is ready for the separate comprehensive remediation and verification phase.