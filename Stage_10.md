STAGE 10 — COMPLETE ORGANIZATION MANAGEMENT IMPLEMENTATION
==========================================================

Employee Directory, Interactive Organization Chart, Employee Lifecycle & Organizational Administration
------------------------------------------------------------------------------------------------------

1\. PRIMARY OBJECTIVE
=====================

Implement a complete, production-oriented Organization Management module for the existing Employee Portal / HRMS.

This must be a fully functional, database-backed module, not a static UI, prototype, placeholder, or demonstration-only interface.

Organization Management must become the central source of organizational information across the application.

It must manage:

1.  Organization structure.
    
2.  Departments and sub-departments.
    
3.  Business units and teams.
    
4.  Employee Directory.
    
5.  Interactive Organization Chart.
    
6.  Employee profiles and organizational information.
    
7.  Designations and job titles.
    
8.  Job grades and levels.
    
9.  Reporting manager relationships.
    
10.  Office locations and work locations.
    
11.  Employee lifecycle management.
    
12.  Employee onboarding information.
    
13.  Employee transfers.
    
14.  Promotions and designation changes.
    
15.  Employment history.
    
16.  Employee skills and certifications.
    
17.  Organization analytics and dashboard.
    
18.  Organization settings.
    
19.  Organizational change history.
    
20.  Cross-module integration.
    

Inspect the existing project before implementation. Understand its current architecture and preserve all existing functionality.

Do not rebuild existing authentication, employee management, RBAC, audit, notification, or file-storage infrastructure.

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
    
*   Existing shared design system and dashboard layouts.
    

Reuse the existing implementations.

Do not introduce TypeScript, another ORM, another authentication provider, or duplicate infrastructure.

Before modifying files, inspect:

*   schema.prisma
    
*   Existing Employee model and relations.
    
*   Existing Department model.
    
*   Existing role and permission definitions.
    
*   Authentication and session services.
    
*   Audit logging services.
    
*   Notification services.
    
*   Employee and Admin layouts.
    
*   Existing module navigation.
    
*   Previous module services and APIs.
    
*   Existing file-storage abstractions.
    

Do not assume that conceptual models listed below are missing. Inspect first.

3\. ROLE AND ACCESS CONTROL
===========================

Use the existing roles:

*   EMPLOYEE
    
*   MANAGER
    
*   HR\_ADMIN
    
*   FINANCE\_ADMIN
    
*   IT\_ADMIN
    
*   SUPER\_ADMIN
    
*   DEMO\_VIEWER
    

All permissions must be enforced on the server, including API handlers and service methods.

EMPLOYEE
--------

May:

*   View authorized employee directory information.
    
*   Search colleagues.
    
*   View permitted employee profiles.
    
*   View organization chart.
    
*   Navigate permitted reporting relationships.
    
*   View their own employment information.
    
*   Edit explicitly permitted personal profile fields.
    
*   Maintain permitted skills and professional information.
    
*   View their own employment history where policy allows.
    

Cannot:

*   Change official employment information.
    
*   Change department or designation.
    
*   Change reporting manager.
    
*   Change employee status.
    
*   Modify organizational structure.
    
*   Access confidential HR records.
    

MANAGER
-------

May:

*   View permitted team employee profiles.
    
*   View direct and indirect reporting relationships according to authorization.
    
*   View team organizational structure.
    
*   Access permitted team information.
    
*   View relevant employment information required for management.
    
*   Initiate authorized organizational change requests if supported by workflow.
    

Cannot:

*   Modify arbitrary employee records.
    
*   Access employees outside permitted scope.
    
*   Access confidential salary, banking, tax, or restricted HR information.
    
*   Assign themselves as an employee's manager without authorization.
    

HR\_ADMIN
---------

May:

*   Manage employee organizational records.
    
*   Create and manage departments and teams.
    
*   Manage designations and job grades.
    
*   Manage reporting relationships.
    
*   Manage locations.
    
*   Process transfers and promotions.
    
*   Manage employee lifecycle information.
    
*   Manage professional employee profiles.
    
*   Access authorized organization analytics.
    
*   Maintain organization configuration.
    

HR\_ADMIN must not automatically receive unrestricted Payroll, salary, bank, or tax access.

FINANCE\_ADMIN
--------------

May access only the employee information required for authorized financial workflows.

No unrestricted HR profile or organization administration.

IT\_ADMIN
---------

May access only the organizational information necessary for authorized IT operations.

No unrestricted HR profile or organization administration.

SUPER\_ADMIN
------------

Full authorized system and organization administration.

DEMO\_VIEWER
------------

*   Read-only.
    
*   Isolated demo organization data.
    
*   No access to real employee records.
    
*   No mutation endpoints.
    
*   No cross-tenant or real-data access.
    
*   Demo records must never be treated as production employee records.
    

4\. ORGANIZATION STRUCTURE MANAGEMENT
=====================================

Build a complete department and organization structure management system.

Features:

*   Create departments.
    
*   Edit departments.
    
*   Activate and deactivate departments.
    
*   Archive departments when appropriate.
    
*   Create parent departments.
    
*   Create sub-departments.
    
*   Create divisions.
    
*   Create business units.
    
*   Create teams.
    
*   Assign department heads.
    
*   Assign department managers.
    
*   Assign employees to departments.
    
*   Assign teams to departments.
    
*   Configure department codes.
    
*   Configure department names and descriptions.
    
*   Configure organizational hierarchy.
    
*   View department employee counts.
    
*   Search and filter departments.
    
*   View department history.
    
*   Handle department transfers.
    
*   Handle department mergers and restructuring.
    
*   Identify departments without heads.
    
*   Identify departments with no active employees.
    
*   Prevent invalid parent-child relationships.
    
*   Prevent circular department hierarchies.
    
*   Prevent deletion of departments with active employees or historical dependencies.
    

Support effective dates for organizational changes.

A department transfer or restructure must not erase historical relationships.

Department records referenced by finalized historical records must be retained or archived rather than destructively deleted.

5\. EMPLOYEE DIRECTORY — CORE REQUIREMENT
=========================================

Implement a complete Employee Directory.

Route:

/employee/directory

Authorized HR/Admin route may also be provided under:

/admin/organization/directory

Use the existing project routing conventions if equivalent routes already exist.

The directory must be database-backed.

5.1 Directory views
-------------------

Provide:

*   Table view.
    
*   Employee card view.
    
*   Responsive mobile view.
    
*   Search.
    
*   Filtering.
    
*   Sorting.
    
*   Pagination.
    
*   Loading states.
    
*   Empty states.
    
*   Error states.
    

5.2 Search functionality
------------------------

Allow searching by:

*   Employee name.
    
*   Employee ID.
    
*   Work email.
    
*   Designation.
    
*   Department.
    
*   Team.
    
*   Location.
    
*   Reporting manager.
    
*   Skills, where authorized.
    

Search must be server-side and efficiently indexed.

Avoid loading the complete employee database into browser memory.

5.3 Filters
-----------

Support filters for:

*   Department.
    
*   Sub-department.
    
*   Team.
    
*   Designation.
    
*   Job grade.
    
*   Location.
    
*   Employment type.
    
*   Employment status.
    
*   Reporting manager.
    
*   Joining date range.
    
*   Probation status.
    
*   Active/inactive status.
    

Filters must work together.

Provide a clear-all-filters action.

5.4 Sorting
-----------

Support sorting by:

*   Employee name.
    
*   Employee ID.
    
*   Joining date.
    
*   Department.
    
*   Designation.
    
*   Location.
    
*   Employment status.
    

Sorting must use server-supported queries.

5.5 Employee directory card
---------------------------

Display permitted information:

*   Employee photograph or avatar.
    
*   Employee name.
    
*   Employee ID.
    
*   Designation.
    
*   Department.
    
*   Team.
    
*   Office location.
    
*   Work email, when permitted.
    
*   Reporting manager.
    
*   Employment status, when permitted.
    

Do not expose confidential employee information.

5.6 Directory profile opening
-----------------------------

Clicking an employee must open the corresponding employee profile or authorized detail view.

The profile should contain appropriate sections:

1.  Overview.
    
2.  Professional information.
    
3.  Organization information.
    
4.  Reporting relationships.
    
5.  Employment information.
    
6.  Skills.
    
7.  Certifications.
    
8.  Employment history.
    
9.  Organizational changes.
    
10.  Permitted contact information.
    

Apply role-based field visibility.

5.7 Directory export
--------------------

Authorized administrators may export permitted employee directory information.

Requirements:

*   CSV export.
    
*   Respect filters and authorization.
    
*   Avoid exposing restricted information.
    
*   Prevent CSV formula injection.
    
*   Record export events in audit logs.
    
*   Do not provide unrestricted exports to ordinary employees.
    
*   Large exports must use safe server-side processing and sensible limits.
    

6\. INTERACTIVE ORGANIZATION CHART — CORE REQUIREMENT
=====================================================

Implement a fully interactive organization chart using actual saved employee and reporting relationships.

Do not create a static chart with hardcoded names or sample relationships.

The chart must be generated dynamically from the database.

Possible route:

/employee/org-chart

Admin route:

/admin/organization/org-chart

Follow existing routing conventions.

6.1 Chart modes
---------------

Support:

1.  Reporting hierarchy.
    
2.  Department hierarchy.
    
3.  Department-focused hierarchy.
    
4.  Manager-focused hierarchy.
    

Do not incorrectly assume department ownership and reporting relationships are identical.

6.2 Employee nodes
------------------

Each node should display:

*   Employee photograph/avatar.
    
*   Employee name.
    
*   Designation.
    
*   Department or team.
    
*   Employee ID where permitted.
    
*   Direct report count.
    
*   Reporting relationship indicator where relevant.
    

Keep cards readable and visually consistent with the existing design system.

6.3 Interactive controls
------------------------

Implement:

*   Zoom in.
    
*   Zoom out.
    
*   Drag and pan.
    
*   Expand nodes.
    
*   Collapse nodes.
    
*   Expand department.
    
*   Collapse department.
    
*   Search employees.
    
*   Highlight searched employee.
    
*   Highlight reporting chain.
    
*   Highlight direct reports.
    
*   Highlight indirect reports.
    
*   Navigate upward to reporting managers.
    
*   Open employee profile by selecting a node.
    
*   Fit chart to screen.
    
*   Return to organization root.
    
*   Reset zoom and position.
    
*   Filter by department.
    
*   Filter by designation.
    
*   Filter by location.
    
*   Filter by employment status.
    
*   Switch hierarchy views.
    

6.4 Search behavior
-------------------

When an employee is searched:

*   Find the employee through the server-backed search API.
    
*   Highlight the corresponding node.
    
*   Display the employee's reporting chain.
    
*   Allow navigation to their team.
    
*   Show a clear not-found state.
    
*   Respect employee visibility permissions.
    

6.5 Manager-focused view
------------------------

When a manager is selected:

*   Show the manager.
    
*   Show direct reports.
    
*   Allow expanding indirect reports.
    
*   Display team size.
    
*   Display the reporting chain.
    
*   Allow opening authorized employee profiles.
    

6.6 Large organization support
------------------------------

Do not load thousands of nodes unnecessarily.

Implement:

*   Lazy loading of child nodes.
    
*   Server-side hierarchy retrieval.
    
*   Search-based navigation.
    
*   Pagination or progressive expansion where appropriate.
    
*   Efficient database indexes.
    
*   Stable node identifiers.
    
*   Cycle detection.
    
*   Loading and error states.
    

Avoid expensive repeated database queries for each chart node.

6.7 Accessibility
-----------------

Provide:

*   Keyboard-accessible controls.
    
*   Appropriate accessible labels.
    
*   Focus indicators.
    
*   A list/table alternative to the visual chart.
    
*   Usable zoom controls.
    
*   Responsive layout.
    

6.8 Chart correctness
---------------------

The chart must reflect current effective reporting relationships.

Where historical views are supported, allow authorized administrators to select a historical date and reconstruct the hierarchy from effective-dated records.

Never fabricate reporting relationships when data is incomplete.

Display an appropriate warning for employees with missing managers, invalid relationships, or incomplete organization records.

7\. DESIGNATION AND JOB TITLE MANAGEMENT
========================================

Create a designation management interface.

Features:

*   Create designation.
    
*   Edit designation.
    
*   Activate/deactivate designation.
    
*   Designation name.
    
*   Designation code.
    
*   Description.
    
*   Department mapping where applicable.
    
*   Job level.
    
*   Job grade.
    
*   Designation hierarchy.
    
*   Employee count.
    
*   Effective dates.
    
*   Historical changes.
    

Example designations:

*   Trainee.
    
*   Junior Developer.
    
*   Software Engineer.
    
*   Senior Software Engineer.
    
*   Technical Lead.
    
*   Engineering Manager.
    
*   Department Head.
    

These are examples only.

Do not hardcode a fixed designation hierarchy.

Allow authorized administrators to configure company-specific job titles and levels.

8\. JOB GRADES AND LEVELS
=========================

Support:

*   Configurable job grades.
    
*   Job bands.
    
*   Level hierarchy.
    
*   Grade descriptions.
    
*   Active/inactive status.
    
*   Effective dates.
    
*   Employee mapping.
    
*   Grade history.
    

Do not automatically connect grade changes to payroll compensation.

Any compensation-related integration must follow existing Payroll authorization and approved workflows.

9\. EMPLOYMENT CATEGORIES
=========================

Support configurable employment types, including:

*   Full-time.
    
*   Part-time.
    
*   Contract.
    
*   Intern.
    
*   Temporary.
    
*   Consultant, where applicable.
    

Support employment status and lifecycle distinctions such as:

*   Preboarding.
    
*   Active.
    
*   Probation.
    
*   Confirmed.
    
*   Suspended, where authorized.
    
*   Notice period.
    
*   Exited.
    
*   Archived.
    

Do not confuse account activation status with employment status.

10\. REPORTING MANAGER MANAGEMENT
=================================

Implement complete reporting relationship management.

Features:

*   Assign reporting manager.
    
*   Reassign reporting manager.
    
*   View direct reports.
    
*   View indirect reports.
    
*   View team size.
    
*   Support temporary acting manager assignments.
    
*   Support secondary/dotted-line reporting where configured.
    
*   Maintain effective dates.
    
*   Maintain historical reporting relationships.
    
*   View previous manager history.
    
*   Handle manager transfers.
    
*   Handle manager exits.
    
*   Detect employees without managers.
    
*   Detect invalid reporting relationships.
    

Mandatory validation:

*   Employee cannot report to themselves.
    
*   Employee cannot be assigned a reporting chain that creates a cycle.
    
*   Invalid or inactive manager assignments must be rejected according to policy.
    
*   Unauthorized users cannot modify reporting relationships.
    
*   A manager cannot gain access to arbitrary employees merely by manipulating request parameters.
    

Preserve historical relationships for completed approvals and finalized reviews.

Do not rewrite historical approval ownership when the current reporting manager changes.

11\. OFFICE AND WORK LOCATION MANAGEMENT
========================================

Implement location administration.

Features:

*   Create office locations.
    
*   Edit locations.
    
*   Activate/deactivate locations.
    
*   Office name.
    
*   Location code.
    
*   Address.
    
*   City.
    
*   State.
    
*   Country.
    
*   Time zone.
    
*   Office contact information where appropriate.
    
*   Location status.
    
*   Department mapping.
    
*   Employee mapping.
    
*   Location employee count.
    
*   Remote work location support.
    
*   Hybrid work designation.
    
*   Employee location history.
    

Integrate with Attendance geofencing and shift policies.

Do not silently change attendance geo-fence rules when a location is edited.

Location-specific holiday and calendar rules must reuse existing calendar infrastructure where available.

12\. EMPLOYEE LIFECYCLE MANAGEMENT
==================================

Support organizational employee lifecycle events.

Lifecycle functionality:

1.  New employee record.
    
2.  Preboarding.
    
3.  Joining.
    
4.  Probation.
    
5.  Confirmation.
    
6.  Department transfer.
    
7.  Designation change.
    
8.  Promotion.
    
9.  Manager change.
    
10.  Location change.
    
11.  Employment-type change.
    
12.  Notice period.
    
13.  Resignation.
    
14.  Termination.
    
15.  Retirement where applicable.
    
16.  Exit.
    
17.  Archival.
    

Every lifecycle event must preserve:

*   Employee reference.
    
*   Event type.
    
*   Previous state.
    
*   New state.
    
*   Effective date.
    
*   Initiating user.
    
*   Reason or notes where applicable.
    
*   Approval status if applicable.
    
*   Audit reference.
    
*   Created timestamp.
    
*   Updated timestamp.
    

Implement lifecycle transition validation.

Do not permit arbitrary state changes through direct API calls.

Do not permanently delete employees who have historical transactions.

13\. EMPLOYEE ONBOARDING ORGANIZATIONAL SETUP
=============================================

Integrate with the existing invitation and activation infrastructure.

During employee setup, authorized users should be able to configure:

*   Employee ID.
    
*   Employee name.
    
*   Work email.
    
*   Joining date.
    
*   Department.
    
*   Team.
    
*   Designation.
    
*   Job grade.
    
*   Reporting manager.
    
*   Office location.
    
*   Employment type.
    
*   Probation information.
    
*   Work schedule references where supported.
    
*   Employment status.
    
*   Required document status.
    

Use the existing employee invitation, activation, and authentication services.

Do not create another login or registration system.

Employee ID generation must be configurable and collision-safe.

An invited user must not automatically become an active employee without the existing required activation process.

14\. EMPLOYEE TRANSFERS
=======================

Implement an employee transfer workflow.

Transfer types:

*   Department transfer.
    
*   Team transfer.
    
*   Location transfer.
    
*   Reporting manager transfer.
    
*   Employment-type change.
    
*   Other authorized organizational transfers.
    

Transfer details:

*   Employee.
    
*   Existing department.
    
*   New department.
    
*   Existing manager.
    
*   New manager.
    
*   Existing location.
    
*   New location.
    
*   Effective date.
    
*   Transfer reason.
    
*   Initiator.
    
*   Approval status.
    
*   Supporting notes or documents where appropriate.
    

Requirements:

*   Validate the target department and manager.
    
*   Prevent invalid relationships.
    
*   Maintain transfer history.
    
*   Update current organizational relationships at the correct effective time.
    
*   Preserve historical relationships.
    
*   Audit every change.
    
*   Notify relevant stakeholders.
    
*   Handle pending future-dated transfers.
    
*   Prevent duplicate or conflicting transfers.
    

15\. PROMOTION AND DESIGNATION CHANGE
=====================================

Implement a promotion/designation-change workflow.

Features:

*   Current designation.
    
*   New designation.
    
*   Current job grade.
    
*   New job grade.
    
*   Department.
    
*   Effective date.
    
*   Reason.
    
*   Authorized initiator.
    
*   Approval status where required.
    
*   Supporting documentation where permitted.
    
*   Historical record.
    

Do not automatically modify salary, bonus, tax, or payroll information.

If a compensation change is required, use the existing authorized Payroll workflow and permissions.

16\. EMPLOYEE SKILLS AND CERTIFICATIONS
=======================================

Implement professional skills management.

Skills:

*   Skill name.
    
*   Category.
    
*   Proficiency level.
    
*   Experience information where appropriate.
    
*   Employee association.
    
*   Verification status.
    
*   Last updated date.
    

Certification information:

*   Certification name.
    
*   Issuer.
    
*   Issue date.
    
*   Expiry date.
    
*   Verification status.
    
*   Private attachment reference where applicable.
    

Features:

*   Employees maintain permitted skills.
    
*   Employees submit certifications.
    
*   HR can verify certifications.
    
*   Search employees by skill.
    
*   Filter by skill, proficiency, department, and location.
    
*   Track upcoming certification expirations.
    
*   Notify employees where appropriate.
    

Do not expose private certificate files through public URLs.

17\. EMPLOYEE ORGANIZATION DASHBOARD
====================================

Create:

/admin/organization

Dashboard must display real database-backed information.

Metrics:

*   Total employees.
    
*   Active employees.
    
*   Inactive employees.
    
*   Employees on probation.
    
*   Employees in notice period.
    
*   Employees by department.
    
*   Employees by location.
    
*   Employees by designation.
    
*   Employees by job grade.
    
*   Employees by employment type.
    
*   Recent joiners.
    
*   Recent transfers.
    
*   Recent promotions.
    
*   Upcoming probation confirmations.
    
*   Employees without reporting managers.
    
*   Departments without department heads.
    
*   Incomplete employee organization profiles.
    

Provide:

*   Charts.
    
*   Date filters.
    
*   Department filters.
    
*   Location filters.
    
*   Drill-down to employee records.
    
*   Loading states.
    
*   Empty states.
    
*   Permission-aware summaries.
    

Use real database queries.

Do not create fabricated dashboard metrics.

18\. ORGANIZATION SETTINGS
==========================

Implement authorized organization settings.

Possible settings:

*   Organization name.
    
*   Organization code.
    
*   Company logo.
    
*   Department configuration.
    
*   Designation configuration.
    
*   Job grade configuration.
    
*   Employment types.
    
*   Location configuration.
    
*   Employee ID generation format.
    
*   Reporting relationship rules.
    
*   Employee profile field visibility.
    
*   Transfer workflow configuration.
    
*   Promotion workflow configuration.
    
*   Lifecycle configuration.
    
*   Organization chart display settings.
    

Use existing company settings infrastructure where available.

Do not duplicate system-wide settings models unnecessarily.

All sensitive setting changes must be authorized and audited.

19\. EMPLOYEE PROFILE FIELD PRIVACY
===================================

Create a clear field-level access policy.

General directory information may include:

*   Employee name.
    
*   Work email where permitted.
    
*   Designation.
    
*   Department.
    
*   Team.
    
*   Location.
    
*   Reporting manager.
    
*   Work profile photograph/avatar.
    

Restricted fields include:

*   Salary.
    
*   Bank account information.
    
*   PAN.
    
*   Aadhaar.
    
*   Tax declarations.
    
*   Personal address.
    
*   Private phone number.
    
*   Confidential HR notes.
    
*   Disciplinary records.
    
*   Medical or other sensitive information.
    

These fields must never be exposed through general directory endpoints or organization chart APIs.

Do not rely only on frontend hiding.

Sanitize responses at the service/API layer.

20\. CROSS-MODULE INTEGRATION
=============================

Organization Management must integrate with all previous stages.

Stage 3 — Leave
---------------

*   Employee department and manager mapping.
    
*   Manager approval routing.
    
*   Current and historical reporting relationships.
    
*   Team-level information where authorized.
    

Stage 4 — Attendance
--------------------

*   Employee location.
    
*   Office assignment.
    
*   Shift-related organizational mapping.
    
*   Manager and team mapping.
    
*   Location integration with existing geofencing.
    

Stage 5 — Payroll
-----------------

*   Authorized employee employment information.
    
*   Department and designation mapping.
    
*   Employment status and effective dates.
    
*   Preserve payroll snapshots.
    
*   Do not expose Payroll data to HR\_ADMIN unless explicitly permitted by the existing security model.
    

Stage 6 — Travel & Expenses
---------------------------

*   Employee department.
    
*   Job grade.
    
*   Location.
    
*   Reporting manager.
    
*   Approval routing.
    
*   Expense-policy mapping.
    

Stage 7 — Performance
---------------------

*   Review participant selection.
    
*   Manager assignment.
    
*   Reporting hierarchy.
    
*   Department-based reports.
    
*   Historical review assignments.
    

Stage 8 — Learning
------------------

*   Department-based course targeting.
    
*   Employee skill information.
    
*   Designation-based learning assignments.
    
*   Development plans and learning recommendations.
    

Stage 9 — Engagement
--------------------

*   Department and team targeting.
    
*   Employee groups.
    
*   Recognition.
    
*   Survey targeting.
    
*   Events.
    
*   Announcements.
    

Stage 11 — Service Desk
-----------------------

*   Employee department.
    
*   Office location.
    
*   Reporting manager.
    
*   IT and Finance ticket routing.
    
*   Authorized organizational information.
    

Integration rules:

*   Reuse central employee identifiers.
    
*   Do not duplicate employee records.
    
*   Preserve historical snapshots.
    
*   Use effective dates for organizational changes.
    
*   Avoid breaking existing API contracts.
    
*   Do not silently change existing module permissions.
    
*   Ensure future organizational changes do not rewrite finalized historical records.
    

21\. NAVIGATION AND UI
======================

Integrate Stage 10 into the existing Admin and Employee navigation.

Suggested admin navigation:

*   Organization Dashboard.
    
*   Employee Directory.
    
*   Organization Chart.
    
*   Departments & Teams.
    
*   Designations.
    
*   Job Grades.
    
*   Reporting Managers.
    
*   Office Locations.
    
*   Employee Lifecycle.
    
*   Transfers & Promotions.
    
*   Skills & Certifications.
    
*   Organization Settings.
    

Employee navigation:

*   Employee Directory.
    
*   Organization Chart.
    
*   My Profile.
    

Use existing design tokens, layouts, components, toast system, forms, and loading patterns.

UI must be:

*   Responsive.
    
*   Accessible.
    
*   Consistent with the existing portal.
    
*   Clear and user-friendly.
    
*   Functional on desktop and mobile.
    

Do not introduce a second design system.

Every visible button, menu item, search field, filter, form, tab, and action must perform its intended operation.

Do not leave placeholder pages or decorative controls.

22\. DATABASE AND DATA INTEGRITY
================================

Inspect the existing Prisma schema first.

Potential conceptual entities:

*   Department.
    
*   Team.
    
*   BusinessUnit.
    
*   Designation.
    
*   JobGrade.
    
*   OfficeLocation.
    
*   EmployeeOrganizationProfile.
    
*   ReportingRelationship.
    
*   EmployeeEmploymentHistory.
    
*   EmployeeTransfer.
    
*   EmployeePromotion.
    
*   EmployeeSkill.
    
*   EmployeeCertification.
    
*   OrganizationSettings.
    

These are conceptual only.

Reuse existing models and extend only where necessary.

Requirements:

*   Correct Employee relations.
    
*   Unique employee identifiers.
    
*   Appropriate indexes.
    
*   Referential integrity.
    
*   Valid parent-child department relationships.
    
*   Effective-dated relationships.
    
*   Historical records.
    
*   Duplicate prevention.
    
*   Safe concurrent updates.
    
*   Consistent status transitions.
    
*   Audit references.
    
*   No destructive deletion of referenced historical records.
    

For MongoDB and Prisma, inspect the actual connector and transaction capabilities before implementing transaction-dependent operations.

Do not assume relational database behavior where MongoDB behavior differs.

23\. API AND SERVICE REQUIREMENTS
=================================

Implement the module using the existing project architecture.

Provide appropriate API/service functionality for:

*   Employee directory search.
    
*   Employee profile retrieval.
    
*   Authorized employee profile updates.
    
*   Department CRUD.
    
*   Team CRUD.
    
*   Designation CRUD.
    
*   Job grade CRUD.
    
*   Location CRUD.
    
*   Reporting manager assignment.
    
*   Reporting hierarchy retrieval.
    
*   Organization chart child-node retrieval.
    
*   Organization chart search.
    
*   Department hierarchy retrieval.
    
*   Employee transfers.
    
*   Employee promotions.
    
*   Employee lifecycle changes.
    
*   Skills management.
    
*   Certification management.
    
*   Organization dashboard metrics.
    
*   Organization settings.
    
*   Directory export.
    

Requirements:

*   Server-side authentication.
    
*   Server-side authorization.
    
*   CSRF for mutations.
    
*   Input validation.
    
*   Safe error handling.
    
*   Rate limiting where appropriate.
    
*   Pagination.
    
*   Efficient queries.
    
*   Audit logging.
    
*   Notification integration.
    
*   No trust in client-supplied role or employee ownership.
    
*   No unrestricted employee record exposure.
    

Follow existing endpoint naming and response conventions.

24\. AUDIT LOGGING AND NOTIFICATIONS
====================================

Audit important organizational events:

*   Employee created.
    
*   Employee updated.
    
*   Department created or modified.
    
*   Designation changes.
    
*   Reporting manager changes.
    
*   Employee transfer.
    
*   Promotion.
    
*   Location change.
    
*   Employment status change.
    
*   Lifecycle transition.
    
*   Certification verification.
    
*   Organization settings changes.
    
*   Employee directory exports.
    

Notifications should be sent where appropriate for:

*   New employee onboarding.
    
*   Manager reassignment.
    
*   Department transfer.
    
*   Location transfer.
    
*   Promotion.
    
*   Probation confirmation reminders.
    
*   Certification expiry reminders.
    
*   Relevant organizational announcements.
    

Reuse the existing notification infrastructure.

Avoid duplicate or excessive notifications.

25\. SCHEDULED AND FUTURE-DATED OPERATIONS
==========================================

Support effective-dated organizational changes.

Where a future-dated change is configured:

*   Store it as pending.
    
*   Validate it before its effective date.
    
*   Apply it only at the correct effective time.
    
*   Prevent duplicate execution.
    
*   Record success or failure.
    
*   Make retries safe.
    
*   Preserve audit history.
    

If a scheduler or cron infrastructure already exists, reuse it.

Do not claim automatic scheduling is operational unless a real execution mechanism is configured and verified.

26\. TESTING REQUIREMENTS
=========================

Write comprehensive tests.

Employee Directory
------------------

*   Search.
    
*   Filtering.
    
*   Sorting.
    
*   Pagination.
    
*   Employee profile access.
    
*   Restricted fields.
    
*   CSV export.
    
*   Formula injection prevention.
    

Organization Structure
----------------------

*   Department creation.
    
*   Sub-department creation.
    
*   Parent validation.
    
*   Circular hierarchy prevention.
    
*   Department archive.
    
*   Employee mapping.
    
*   Department restructuring.
    

Organization Chart
------------------

*   Real hierarchy retrieval.
    
*   Direct reports.
    
*   Indirect reports.
    
*   Expand/collapse.
    
*   Search.
    
*   Highlighting.
    
*   Manager-focused view.
    
*   Department view.
    
*   Missing manager handling.
    
*   Cycle detection.
    
*   Large organization pagination/lazy loading.
    
*   Access restrictions.
    

Reporting Managers
------------------

*   Manager assignment.
    
*   Manager reassignment.
    
*   Self-reporting rejection.
    
*   Circular reporting rejection.
    
*   Invalid manager rejection.
    
*   Historical relationship preservation.
    
*   Unauthorized access prevention.
    

Employee Lifecycle
------------------

*   Onboarding.
    
*   Joining.
    
*   Probation.
    
*   Confirmation.
    
*   Transfer.
    
*   Promotion.
    
*   Notice period.
    
*   Exit.
    
*   Archival.
    
*   Invalid transition rejection.
    

Locations and Designations
--------------------------

*   CRUD.
    
*   Employee mapping.
    
*   Deactivation validation.
    
*   Historical preservation.
    

Security
--------

Test every role:

*   EMPLOYEE.
    
*   MANAGER.
    
*   HR\_ADMIN.
    
*   FINANCE\_ADMIN.
    
*   IT\_ADMIN.
    
*   SUPER\_ADMIN.
    
*   DEMO\_VIEWER.
    

Test direct API access, manipulated employee IDs, unauthorized field access, and unauthorized mutations.

Cross-module regression
-----------------------

Run regression tests for Stages 3–9.

Specifically verify:

*   Leave manager approval routing.
    
*   Attendance location relationships.
    
*   Payroll isolation.
    
*   Travel expense approval hierarchy.
    
*   Performance reviewer assignments.
    
*   Learning employee targeting.
    
*   Engagement targeting.
    
*   Existing dashboard and navigation behavior.
    

Test classification
-------------------

Clearly distinguish:

1.  Unit tests.
    
2.  Mocked service/API tests.
    
3.  Live MongoDB integration tests.
    
4.  UI/browser tests.
    
5.  Cross-module regression tests.
    

Never describe mocked tests as live database integration.

27\. DATABASE SAFETY — STRICT RULES
===================================

You are authorized to inspect, implement, and validate code.

You are NOT authorized to:

*   Run prisma db push.
    
*   Run destructive migrations.
    
*   Reset the database.
    
*   Drop collections.
    
*   Delete production records.
    
*   Modify production data.
    
*   Seed the database.
    
*   Run bulk employee modifications.
    
*   Execute production lifecycle changes.
    
*   Change production environment variables.
    

Do not run database deployment or destructive operations without my explicit approval.

You may:

*   Inspect the schema.
    
*   Modify schema source files.
    
*   Run Prisma validation.
    
*   Generate Prisma Client.
    
*   Run tests with isolated test data or mocks.
    
*   Run the production build.
    
*   Perform read-only checks.
    

Do not weaken security or change authorization rules to make tests pass.

Do not compromise previous module functionality.

28\. IMPLEMENTATION EXECUTION PLAN
==================================

Implement the entire Stage 10 module as one consolidated implementation.

Use a logical internal sequence:

1.  Inspect existing architecture and schema.
    
2.  Identify reusable models and infrastructure.
    
3.  Plan minimal schema changes.
    
4.  Implement organization structure services.
    
5.  Implement employee directory APIs and UI.
    
6.  Implement interactive organization chart.
    
7.  Implement designations and grades.
    
8.  Implement reporting relationships.
    
9.  Implement locations.
    
10.  Implement employee lifecycle.
    
11.  Implement transfers and promotions.
    
12.  Implement skills and certifications.
    
13.  Implement organization dashboard.
    
14.  Implement settings.
    
15.  Integrate previous modules.
    
16.  Implement notifications and auditing.
    
17.  Add comprehensive tests.
    
18.  Run Prisma validation.
    
19.  Generate Prisma Client.
    
20.  Run complete automated tests.
    
21.  Run production build.
    
22.  Report remaining risks and deployment prerequisites.
    

Do not stop after creating database models or APIs.

Complete the functional UI and backend.

29\. FINAL ACCEPTANCE CRITERIA
==============================

Stage 10 is not complete unless:

*   Organization structure is database-backed.
    
*   Employee Directory works with search, filters, sorting, pagination, and profile access.
    
*   Interactive Organization Chart works with real employee relationships.
    
*   Chart supports zoom, pan, expand, collapse, search, highlighting, and employee navigation.
    
*   Department hierarchy and reporting hierarchy are correctly distinguished.
    
*   Departments and teams are manageable.
    
*   Designations and job grades are configurable.
    
*   Reporting relationships are validated and historically preserved.
    
*   Office locations are manageable.
    
*   Employee lifecycle operations work.
    
*   Transfers and promotions preserve history.
    
*   Employee skills and certifications work.
    
*   Organization dashboard displays real data.
    
*   Organization settings work.
    
*   All seven roles are enforced at the API and service level.
    
*   Demo Viewer remains isolated and read-only.
    
*   Confidential employee information is protected.
    
*   Previous modules continue working.
    
*   Audit logs and notifications are integrated.
    
*   Automated tests pass.
    
*   Prisma validation and generation pass.
    
*   Production build passes.
    

30\. MANDATORY FINAL IMPLEMENTATION REPORT
==========================================

At completion, provide a detailed report containing:

1.  Overall Stage 10 implementation status.
    
2.  Existing architecture inspected.
    
3.  Existing models reused.
    
4.  New models added and why.
    
5.  Schema changes made.
    
6.  Files created.
    
7.  Files modified.
    
8.  API endpoints implemented.
    
9.  UI pages implemented.
    
10.  Employee Directory functionality.
    
11.  Interactive Organization Chart functionality.
    
12.  Department and team functionality.
    
13.  Designation and grade functionality.
    
14.  Reporting manager functionality.
    
15.  Location functionality.
    
16.  Employee lifecycle functionality.
    
17.  Transfer and promotion functionality.
    
18.  Skills and certifications functionality.
    
19.  Dashboard functionality.
    
20.  Role and privacy enforcement.
    
21.  Audit and notification integration.
    
22.  Cross-module integration results.
    
23.  Test counts and exact test classifications.
    
24.  Prisma validation result.
    
25.  Prisma Client generation result.
    
26.  Production build result.
    
27.  Known limitations.
    
28.  Remaining security risks.
    
29.  Live database integration not performed or performed, with evidence.
    
30.  Database deployment prerequisites.
    
31.  Explicit confirmation that no unauthorized DB push, migration, reset, seed, or production write occurred.
    

For every requirement, classify it as:

*   COMPLETE
    
*   PARTIAL
    
*   NOT IMPLEMENTED
    
*   BLOCKED
    
*   NOT VERIFIED
    

Do not claim Stage 10 is production-ready merely because mocked tests pass.

If anything cannot be implemented safely, explain why and report it honestly.

**FINAL INSTRUCTION:** Implement the complete Stage 10 Organization Management module in the existing application. Prioritize correctness, security, maintainability, historical data integrity, and a genuinely interactive Employee Directory and Organization Chart. Preserve every previously implemented stage. Do not run database deployment or destructive operations without my explicit approval.