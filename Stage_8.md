STAGE 8 — LEARNING MANAGEMENT SYSTEM (LMS)
==========================================

Complete Functional, Technical and Implementation Specification
---------------------------------------------------------------

**Project:** Employee Portal / HRMS**Stage:** 8**Module:** Learning Management**Status:** To be implemented**Technology:** Next.js 16 App Router, JavaScript, Prisma ORM v6, MongoDB Atlas**Portals:** Employee Portal and Admin Portal

1\. PROJECT OBJECTIVE
=====================

Implement a complete, professional Learning Management System (LMS) within the existing Employee Portal.

The LMS must enable the organization to create, publish, assign, manage, deliver and evaluate employee learning programs.

It must support:

*   Internal company training.
    
*   Self-paced learning.
    
*   Mandatory employee training.
    
*   Optional courses.
    
*   Manager-recommended training.
    
*   HR-assigned training.
    
*   Technical and non-technical courses.
    
*   Learning materials and resources.
    
*   Videos, PDFs, documents and external learning links.
    
*   Lessons and learning modules.
    
*   Assessments and quizzes.
    
*   Assignments and submissions.
    
*   Course progress tracking.
    
*   Course completion and certification.
    
*   Employee feedback and ratings.
    
*   Training expiry and renewal.
    
*   Learning reports and analytics.
    
*   Integration with Stage 7 Performance Management.
    
*   Notifications and reminders.
    
*   Secure document and learning-material management.
    

The module must be usable in a real organization, not just a collection of static pages or demonstration cards.

Every important button, action, filter, status, form, report and workflow must be functional and connected to the backend.

2\. NON-NEGOTIABLE PROJECT CONSTRAINTS
======================================

2.1 Existing architecture
-------------------------

Reuse the existing project:

*   Next.js 16 App Router.
    
*   JavaScript only.
    
*   MongoDB Atlas.
    
*   Prisma ORM v6.
    
*   Existing authentication and session management.
    
*   Existing RBAC and server-side authorization.
    
*   Existing CSRF protection.
    
*   Existing rate limiting.
    
*   Existing audit logging.
    
*   Existing notification system.
    
*   Existing email infrastructure.
    
*   Existing file-storage infrastructure.
    
*   Existing design system and shared components.
    

Do not create another application, backend, authentication system, database connection or independent design system.

2.2 Exactly nine business modules
---------------------------------

Preserve the existing nine business modules.

Stage 8 is Learning Management. Do not add another business module or change the existing stage roadmap.

2.3 Strict database model restriction
-------------------------------------

**Only two new Prisma models may be introduced for this module:**

1.  Course
    
2.  CourseEnrollment
    

Do not introduce additional Prisma models for:

*   Lessons.
    
*   Modules.
    
*   Assessments.
    
*   Questions.
    
*   Answers.
    
*   Certificates.
    
*   Feedback.
    
*   Course categories.
    
*   Learning paths.
    
*   Training assignments.
    
*   Learning resources.
    
*   Course history.
    
*   Course versions.
    
*   Approval history.
    

Where those capabilities are required, implement their data using appropriate embedded fields, arrays, JSON structures or references inside the two permitted models.

Reuse existing shared models such as Employee, FileAsset, AuditLog and notification models.

Before modifying the schema, inspect the complete existing Prisma schema and its MongoDB conventions.

Do not duplicate existing models, fields or relationships.

If an essential requirement cannot be implemented safely under the two-model restriction, document the limitation instead of silently introducing another model.

2.4 Database safety
-------------------

*   Do not run prisma db push.
    
*   Do not run migrations, database resets or destructive operations.
    
*   Do not seed data.
    
*   Do not modify production data.
    
*   Validate and generate Prisma Client.
    
*   Report the exact schema changes required for development deployment.
    
*   Any database synchronization must be separately approved.
    

3\. USER ROLES AND ACCESS CONTROL
=================================

The application has the following roles:

*   EMPLOYEE
    
*   MANAGER
    
*   HR\_ADMIN
    
*   FINANCE\_ADMIN
    
*   IT\_ADMIN
    
*   SUPER\_ADMIN
    
*   DEMO\_VIEWER
    

3.1 EMPLOYEE
------------

Employees must be able to:

*   View available courses.
    
*   Search and filter courses.
    
*   View course details.
    
*   Enrol in eligible courses.
    
*   View assigned courses.
    
*   Access mandatory training.
    
*   Access optional training.
    
*   Start and continue courses.
    
*   View lessons and learning resources.
    
*   Watch videos and access documents.
    
*   Complete assessments.
    
*   Submit assignments.
    
*   View scores and feedback.
    
*   Track course progress.
    
*   Resume incomplete courses.
    
*   View completed courses.
    
*   Download or view certificates.
    
*   Submit course feedback.
    
*   View their own learning history.
    
*   View course deadlines.
    
*   Receive reminders.
    
*   View training recommendations.
    
*   View development-related learning recommendations.
    

Employees must never access another employee's private enrollment information, assessment answers, scores, submissions or certificates unless explicitly authorized by an applicable business workflow.

3.2 MANAGER
-----------

Managers must be able to:

*   Access their own learning dashboard.
    
*   View learning progress of their direct reports.
    
*   Recommend courses to direct reports.
    
*   Assign recommended training where permitted.
    
*   View mandatory training completion.
    
*   Track overdue training.
    
*   Monitor team learning completion.
    
*   View employee course progress.
    
*   View eligible assessment results.
    
*   Identify employees who have not started assigned training.
    
*   Identify employees who have incomplete training.
    
*   Recommend further learning based on skill gaps.
    
*   View learning development actions originating from Stage 7.
    

Managers must not:

*   Access unrelated departments.
    
*   View all employees without authorization.
    
*   Change HR course configurations.
    
*   Publish or delete HR-managed courses.
    
*   Change employee assessment scores.
    
*   Issue or revoke certificates manually unless an authorized workflow explicitly allows it.
    
*   Override HR policies.
    

Manager access must be restricted to the current authorized reporting hierarchy.

3.3 HR\_ADMIN
-------------

HR Admin is the primary administrator of Learning Management.

HR Admin must be able to:

*   Create courses.
    
*   Edit courses.
    
*   Publish courses.
    
*   Unpublish courses.
    
*   Archive courses.
    
*   Delete eligible draft courses.
    
*   Create and manage course categories using embedded category configuration.
    
*   Create learning paths.
    
*   Create course lessons and modules.
    
*   Upload learning resources.
    
*   Configure assessments.
    
*   Configure questions and answer options.
    
*   Configure passing scores.
    
*   Configure course completion requirements.
    
*   Assign mandatory training.
    
*   Assign optional training.
    
*   Assign training to individual employees.
    
*   Assign training to departments.
    
*   Assign training to designations or eligible employee groups.
    
*   Assign training to multiple employees.
    
*   Set deadlines.
    
*   Configure renewal periods.
    
*   Review enrollment statistics.
    
*   Monitor employee progress.
    
*   Review assignment submissions.
    
*   Review assessment results.
    
*   Configure certificates.
    
*   Review employee feedback.
    
*   Generate reports.
    
*   Export authorized reports.
    
*   Manage course availability.
    
*   Manage training notifications.
    
*   View course activity and audit history.
    

HR Admin must not gain access to payroll, salary, bank account, tax or other confidential finance information through Learning Management.

3.4 FINANCE\_ADMIN
------------------

*   No Learning administration access.
    
*   No access to HR learning reports.
    
*   No access to employee learning records by default.
    
*   Must not create, publish, modify or delete courses.
    

3.5 IT\_ADMIN
-------------

*   No Learning administration access.
    
*   No access to HR learning records by default.
    
*   Must not create, publish, modify or delete courses.
    

3.6 SUPER\_ADMIN
----------------

Super Admin has unrestricted access to Learning Management.

Must be able to:

*   Access all Learning administration features.
    
*   Manage courses and enrollments.
    
*   Review audit history.
    
*   Correct authorized system-level configuration.
    
*   Investigate failed operations.
    
*   Access all authorized learning reports.
    

All privileged actions must be audited.

3.7 DEMO\_VIEWER
----------------

Demo Viewer must remain completely isolated from real employee and company records.

*   Read-only access only.
    
*   No real course creation.
    
*   No real enrollment.
    
*   No assessment submission.
    
*   No certificate issuance.
    
*   No real employee data.
    
*   No real notifications or email sending.
    
*   No access to production learning records.
    

Demo Viewer must use the existing isolated demo environment and must not be able to modify real data through APIs.

4\. COURSE MANAGEMENT
=====================

4.1 Course creation
-------------------

HR Admin must be able to create a course using a complete course creation form.

Required fields:

*   Course title.
    
*   Course code.
    
*   Short description.
    
*   Detailed description.
    
*   Category.
    
*   Course type.
    
*   Difficulty level.
    
*   Course language.
    
*   Instructor name.
    
*   Instructor information.
    
*   Course thumbnail.
    
*   Course duration.
    
*   Estimated completion time.
    
*   Learning objectives.
    
*   Prerequisites.
    
*   Target audience.
    
*   Skills covered.
    
*   Course tags.
    
*   Course visibility.
    
*   Enrollment availability.
    
*   Start date.
    
*   End date.
    
*   Enrollment deadline.
    
*   Course completion deadline.
    
*   Certificate availability.
    
*   Passing criteria.
    
*   Course status.
    

Course types should support:

*   Technical.
    
*   Non-technical.
    
*   Soft skills.
    
*   Compliance.
    
*   Security awareness.
    
*   Leadership.
    
*   Management.
    
*   Professional development.
    
*   Onboarding.
    
*   Product training.
    
*   Department-specific training.
    
*   Custom categories.
    

Course difficulty:

*   Beginner.
    
*   Intermediate.
    
*   Advanced.
    
*   Expert.
    

Course status:

*   DRAFT.
    
*   PUBLISHED.
    
*   UNPUBLISHED.
    
*   ARCHIVED.
    

Do not allow employees to enrol in unpublished or archived courses.

4.2 Course editing
------------------

HR Admin must be able to edit course information.

Important rules:

*   Editing a published course must not silently destroy existing employee progress.
    
*   Existing enrollments must retain their historical information.
    
*   Changes to assessments or completion requirements must not silently change the outcome of already completed enrollments.
    
*   Important changes must be recorded in audit history.
    
*   Course changes affecting active learners should be clearly communicated.
    
*   Course availability and enrollment eligibility must be revalidated on the server.
    

4.3 Course publishing
---------------------

Course publishing must validate:

*   Required course information.
    
*   Course content.
    
*   Learning objectives.
    
*   Required resources.
    
*   Completion criteria.
    
*   Assessment configuration where applicable.
    
*   Certificate configuration where applicable.
    
*   Enrollment settings.
    
*   Availability dates.
    

A course cannot be published if essential required information is missing.

4.4 Course archiving
--------------------

Archived courses:

*   Must not appear in normal course discovery.
    
*   Must not accept new enrollments.
    
*   Must preserve existing enrollment records.
    
*   Must preserve historical certificates and results.
    
*   Must remain available in authorized administrative reports.
    

Do not permanently delete courses with historical enrollments.

5\. COURSE STRUCTURE AND LEARNING CONTENT
=========================================

A course must support multiple learning sections and lessons.

Implement these using embedded structures within the Course model.

5.1 Learning modules
--------------------

Each course may contain multiple modules.

Each module should support:

*   Module ID.
    
*   Module title.
    
*   Description.
    
*   Display order.
    
*   Estimated duration.
    
*   Mandatory or optional designation.
    
*   Module completion criteria.
    
*   Lessons belonging to the module.
    

5.2 Lessons
-----------

Each module may contain multiple lessons.

Each lesson should support:

*   Lesson ID.
    
*   Lesson title.
    
*   Description.
    
*   Content type.
    
*   Learning material reference.
    
*   External resource URL where permitted.
    
*   Video resource reference.
    
*   Document resource reference.
    
*   Estimated duration.
    
*   Display order.
    
*   Mandatory or optional designation.
    
*   Completion requirements.
    

Content types:

*   Text.
    
*   Video.
    
*   PDF.
    
*   Document.
    
*   Presentation.
    
*   External link.
    
*   Audio.
    
*   Image.
    
*   Embedded learning material.
    

5.3 Lesson navigation
---------------------

Employees must be able to:

*   Open a course.
    
*   View its modules.
    
*   Open lessons.
    
*   Navigate to the previous lesson.
    
*   Navigate to the next lesson.
    
*   View completed lessons.
    
*   View incomplete lessons.
    
*   Resume learning.
    
*   View overall progress.
    

A lesson must not automatically become completed merely because an employee opens it.

Completion must follow the configured lesson completion rule.

5.4 Learning resources
----------------------

Support:

*   PDF documents.
    
*   DOC/DOCX documents.
    
*   PPT/PPTX presentations.
    
*   Images.
    
*   Videos.
    
*   External learning links.
    
*   Other explicitly supported file types.
    

Use the existing FileAsset infrastructure and private object storage.

Do not store large file contents directly in MongoDB.

Do not use temporary local or Vercel filesystem storage for persistent course materials.

Resource security:

*   Validate file type.
    
*   Validate file size.
    
*   Validate uploaded content where supported.
    
*   Restrict access to authorized learners.
    
*   Use private signed URLs.
    
*   Prevent unauthorized file access.
    
*   Prevent users from accessing resources belonging to unrelated restricted courses.
    
*   Record relevant upload and deletion operations.
    
*   Never expose private storage credentials.
    

6\. COURSE ENROLLMENT
=====================

6.1 Enrollment methods
----------------------

Support the following enrollment methods:

1.  Employee self-enrollment.
    
2.  HR-assigned enrollment.
    
3.  Manager-recommended enrollment.
    
4.  Manager-assigned enrollment where authorized.
    
5.  Department-wide enrollment.
    
6.  Designation-based enrollment.
    
7.  Employee-group enrollment.
    
8.  Mandatory organization-wide enrollment.
    
9.  Enrollment through a learning path.
    
10.  Enrollment originating from a Stage 7 development action.
    

6.2 Enrollment eligibility
--------------------------

Before enrollment, validate:

*   Employee account is active.
    
*   Course is published.
    
*   Course is available.
    
*   Enrollment period is valid.
    
*   Employee matches target audience.
    
*   Prerequisites are completed.
    
*   Enrollment is not already active or completed.
    
*   Capacity is available if a capacity limit exists.
    
*   Course is not restricted to another employee group.
    

Do not trust client-side enrollment eligibility.

6.3 Enrollment statuses
-----------------------

Support:

*   ASSIGNED.
    
*   ENROLLED.
    
*   IN\_PROGRESS.
    
*   SUBMITTED.
    
*   COMPLETED.
    
*   FAILED.
    
*   OVERDUE.
    
*   CANCELLED.
    
*   WITHDRAWN.
    
*   EXPIRED.
    

Define permitted transitions and enforce them on the server.

Do not permit arbitrary status changes from the frontend.

6.4 Enrollment capacity
-----------------------

Support optional enrollment limits.

When capacity is configured:

*   Prevent enrollment beyond the limit.
    
*   Handle concurrent enrollment safely.
    
*   Do not allow negative remaining capacity.
    
*   Provide a clear full-course message.
    
*   Support a waitlist if enabled.
    

Waitlist entries must be embedded in the appropriate permitted data structure, not stored in another Prisma model.

6.5 Duplicate enrollment
------------------------

Prevent duplicate active enrollment for the same employee and course.

Repeated API requests must not create duplicate records.

Use appropriate database uniqueness constraints where compatible with MongoDB and the existing schema.

7\. MANDATORY AND OPTIONAL TRAINING
===================================

7.1 Mandatory training
----------------------

HR Admin must be able to mark a course as mandatory.

Mandatory training must support:

*   Organization-wide assignment.
    
*   Department-specific assignment.
    
*   Designation-specific assignment.
    
*   Individual assignment.
    
*   Employee-group assignment.
    
*   Deadline configuration.
    
*   Completion tracking.
    
*   Overdue tracking.
    
*   Reminder notifications.
    
*   Renewal requirements.
    

Employees must clearly see that a course is mandatory.

7.2 Optional training
---------------------

Optional courses should allow eligible employees to enrol voluntarily.

Employees must see:

*   Course details.
    
*   Expected duration.
    
*   Difficulty.
    
*   Skills covered.
    
*   Enrollment deadline.
    
*   Course availability.
    
*   Certificate availability.
    
*   Prerequisites.
    

7.3 Assignment changes
----------------------

When an employee changes department, designation or reporting manager:

*   Preserve existing enrollment history.
    
*   Re-evaluate future assignment eligibility only where policy requires it.
    
*   Do not automatically erase completed training.
    
*   Record assignment changes.
    
*   Do not silently cancel mandatory training.
    

8\. ASSESSMENTS AND QUIZZES
===========================

The LMS must support configurable assessments.

Assessment data must be embedded within the permitted Course and CourseEnrollment structures.

8.1 Assessment types
--------------------

Support:

*   Multiple-choice questions.
    
*   Single-choice questions.
    
*   Multiple-select questions.
    
*   True/False questions.
    
*   Short-answer questions.
    
*   Descriptive questions.
    
*   Scenario-based questions.
    
*   Practical assignments.
    

8.2 Assessment configuration
----------------------------

HR Admin must be able to configure:

*   Assessment title.
    
*   Description.
    
*   Assessment instructions.
    
*   Questions.
    
*   Answer options.
    
*   Correct answers.
    
*   Marks per question.
    
*   Total marks.
    
*   Passing percentage.
    
*   Time limit.
    
*   Maximum attempts.
    
*   Randomized question order.
    
*   Randomized answer order where appropriate.
    
*   Negative marking if configured.
    
*   Immediate or delayed result release.
    
*   Manual or automatic evaluation.
    

8.3 Assessment attempts
-----------------------

Employees must be able to:

*   Start an assessment.
    
*   Answer questions.
    
*   Save progress where supported.
    
*   Submit an assessment.
    
*   View remaining time.
    
*   Resume only when the assessment policy permits.
    
*   View their results when released.
    
*   Retake an assessment if permitted.
    

Assessment submission must be protected against duplicate requests.

A timed assessment must enforce its deadline on the server, not only through a browser timer.

8.4 Assessment scoring
----------------------

Automatic scoring must be calculated server-side.

Never send correct answers to the employee before the appropriate result-release stage.

For descriptive questions and practical assignments:

*   Allow manual evaluation by authorized reviewers.
    
*   Store feedback and marks.
    
*   Record the evaluator.
    
*   Record evaluation time.
    
*   Maintain an auditable evaluation history within the permitted structures.
    

8.5 Retakes
-----------

Support configurable retake policies.

Examples:

*   One attempt only.
    
*   Two attempts.
    
*   Three attempts.
    
*   Unlimited attempts.
    
*   Retake after a configured waiting period.
    

The system must preserve previous attempts and their scores.

A retake must not overwrite historical assessment results.

9\. ASSIGNMENTS AND PRACTICAL SUBMISSIONS
=========================================

Courses may include assignments.

Employees must be able to:

*   View assignment instructions.
    
*   View submission deadlines.
    
*   Upload required files.
    
*   Submit text responses.
    
*   Submit supported project documents.
    
*   View submission status.
    
*   View evaluator feedback.
    
*   Resubmit when permitted.
    

Assignment statuses:

*   NOT\_STARTED.
    
*   DRAFT.
    
*   SUBMITTED.
    
*   UNDER\_REVIEW.
    
*   RETURNED.
    
*   ACCEPTED.
    
*   REJECTED.
    
*   LATE.
    

HR Admin or authorized evaluators must be able to:

*   Review submissions.
    
*   Provide comments.
    
*   Assign marks.
    
*   Accept submissions.
    
*   Return submissions for correction.
    
*   Reject submissions.
    
*   Request resubmission.
    

All assignment files must use private FileAsset storage.

Prevent an employee from changing another employee's submission.

10\. COURSE PROGRESS TRACKING
=============================

The system must track learning progress at multiple levels.

10.1 Course-level progress
--------------------------

Track:

*   Enrollment date.
    
*   Course start date.
    
*   Last accessed date.
    
*   Completed modules.
    
*   Completed lessons.
    
*   Total lessons.
    
*   Assessment completion.
    
*   Assignment completion.
    
*   Course progress percentage.
    
*   Time spent where reliably measurable.
    
*   Course completion date.
    
*   Final result.
    

10.2 Module-level progress
--------------------------

Track:

*   Module completion.
    
*   Completed lessons.
    
*   Remaining lessons.
    
*   Module completion percentage.
    

10.3 Lesson-level progress
--------------------------

Track:

*   Not started.
    
*   In progress.
    
*   Completed.
    
*   Last accessed timestamp.
    
*   Completion timestamp.
    

10.4 Progress calculation
-------------------------

Progress must be calculated using configured completion requirements.

Do not use arbitrary frontend values.

Example:

A course contains 10 mandatory lessons.

An employee completes 6.

Lesson-based progress = 60%.

If the course also requires an assessment and assignment, the course must not be marked complete until those required components are completed successfully.

The system must not permit employees to manually set their progress percentage.

10.5 Resume learning
--------------------

Employees must be able to return to the last unfinished lesson.

The system should remember the last accessed module and lesson.

11\. COURSE COMPLETION
======================

A course may define completion conditions such as:

*   All mandatory lessons completed.
    
*   All required modules completed.
    
*   Assessment passed.
    
*   Required assignment accepted.
    
*   Minimum attendance or participation requirement met where applicable.
    
*   Required course activities completed.
    

The completion engine must evaluate all configured requirements.

A course must not become completed just because its progress reaches 100% if mandatory assessment or assignment conditions remain unmet.

When an employee completes a course:

*   Set completion status.
    
*   Record completion timestamp.
    
*   Record final score where applicable.
    
*   Record completion criteria snapshot.
    
*   Record the course version or relevant configuration snapshot.
    
*   Trigger configured notifications.
    
*   Make the certificate available if eligible.
    
*   Update the related Stage 7 development action where applicable.
    

Completed records must retain their historical results.

12\. CERTIFICATE MANAGEMENT
===========================

Support certificates for eligible courses.

12.1 Certificate configuration
------------------------------

HR Admin must be able to configure:

*   Certificate title.
    
*   Issuing organization.
    
*   Course name.
    
*   Employee name.
    
*   Certificate template.
    
*   Issue date.
    
*   Expiry date where applicable.
    
*   Certificate identifier.
    
*   Authorized signatory.
    
*   Certificate conditions.
    

12.2 Certificate issuance
-------------------------

Certificates may be generated automatically after successful completion or issued through an authorized manual process where policy permits.

The system must verify:

*   Enrollment belongs to the employee.
    
*   Course completion requirements are satisfied.
    
*   Assessment requirements are satisfied.
    
*   Certificate eligibility is valid.
    
*   The certificate has not already been issued.
    

12.3 Certificate access
-----------------------

Employees must be able to:

*   View their certificates.
    
*   Download their certificates.
    
*   View issue dates.
    
*   View expiry dates.
    
*   View certificate identifiers.
    

HR Admin must be able to:

*   View issued certificates.
    
*   Review certificate history.
    
*   Revoke a certificate with a mandatory reason.
    
*   Reissue a corrected certificate with an auditable reason.
    

Revocation must not delete historical evidence.

Certificate verification should use an unguessable identifier or secure verification mechanism.

13\. COURSE FEEDBACK AND RATINGS
================================

After a course is completed, employees may submit feedback.

Feedback fields:

*   Overall rating.
    
*   Course content rating.
    
*   Instructor rating.
    
*   Learning material rating.
    
*   Course usefulness.
    
*   Difficulty feedback.
    
*   Written comments.
    
*   Improvement suggestions.
    

Support configurable rating scales.

Rules:

*   One feedback submission per eligible enrollment unless updates are permitted.
    
*   Employees must not submit feedback on behalf of another employee.
    
*   HR Admin may view feedback reports.
    
*   Feedback must not expose private employee information unnecessarily.
    
*   Anonymous feedback may be supported through a privacy-preserving approach.
    
*   Do not promise anonymity if the system retains identifiable information.
    

HR Admin should be able to identify poorly rated courses and improve them.

14\. LEARNING PATHS
===================

Support structured learning paths using embedded course configuration.

Examples:

*   New Employee Onboarding.
    
*   Junior Developer Learning Path.
    
*   Data Analyst Learning Path.
    
*   Leadership Development.
    
*   Cybersecurity Awareness.
    
*   Management Training.
    

A learning path may contain multiple courses in a defined order.

Support:

*   Required courses.
    
*   Optional courses.
    
*   Course sequence.
    
*   Prerequisites.
    
*   Completion conditions.
    
*   Target employee groups.
    
*   Estimated total duration.
    
*   Learning path status.
    

An employee may be required to complete Course A before Course B becomes available.

Learning path progress must be derived from the employee's corresponding enrollment records.

Do not create a separate Learning Path Prisma model.

15\. COURSE RECOMMENDATIONS
===========================

Support learning recommendations from:

*   HR Admin.
    
*   Managers.
    
*   Stage 7 development actions.
    
*   Employee learning interests.
    
*   Prerequisite-based learning paths.
    

Employees must be able to distinguish:

*   Recommended.
    
*   Assigned.
    
*   Mandatory.
    
*   Optional.
    

Recommendations must not automatically become mandatory assignments.

Manager recommendations must be restricted to authorized direct reports.

Employees must be able to view the recommendation reason where provided.

16\. STAGE 7 PERFORMANCE MANAGEMENT INTEGRATION
===============================================

This integration is mandatory.

Stage 7 includes employee development plans and development actions.

Stage 8 must connect to those existing development actions.

16.1 Integration workflow
-------------------------

Example:

1.  Employee completes a performance review.
    
2.  Manager identifies a skill gap.
    
3.  Manager creates a development action in Stage 7.
    
4.  Manager or HR recommends an appropriate Stage 8 course.
    
5.  Employee receives a learning recommendation.
    
6.  Employee enrols or is assigned according to policy.
    
7.  Employee completes the course.
    
8.  Stage 8 records the completion outcome.
    
9.  Stage 7 development action reflects the relevant learning progress.
    

16.2 Integration requirements
-----------------------------

*   Reuse the existing Stage 7 development action structure.
    
*   Do not duplicate development plans.
    
*   Do not create another development action model.
    
*   Preserve the original development action.
    
*   Associate relevant course and enrollment identifiers through supported references or embedded data.
    
*   Do not automatically mark a development action complete merely because a course is enrolled.
    
*   Completion must depend on the development action's configured outcome.
    
*   Preserve audit history.
    
*   Prevent unauthorized access to performance review information.
    

Stage 8 must not expose confidential performance ratings or HR-restricted notes.

17\. TRAINING RENEWAL AND EXPIRY
================================

Support courses that must be repeated periodically.

Examples:

*   Annual cybersecurity awareness.
    
*   Annual workplace safety training.
    
*   Compliance renewal.
    
*   Mandatory policy training.
    
*   Periodic certification renewal.
    

HR Admin must configure:

*   Validity period.
    
*   Renewal frequency.
    
*   Expiry date.
    
*   Renewal reminder schedule.
    
*   Grace period where permitted.
    
*   Re-enrollment requirement.
    

When training expires:

*   Preserve the previous completion record.
    
*   Mark the training as expired where applicable.
    
*   Notify the employee.
    
*   Notify the authorized manager where configured.
    
*   Create or trigger a new enrollment according to policy.
    
*   Preserve the previous certificate and completion history.
    

Do not overwrite old completion records when renewal occurs.

18\. NOTIFICATIONS AND EMAIL
============================

Reuse the existing notification and email infrastructure.

Support notifications for:

### Employee notifications

*   New course assigned.
    
*   Mandatory course assigned.
    
*   Enrollment successful.
    
*   Enrollment rejected where approval applies.
    
*   Course starting soon.
    
*   Course deadline approaching.
    
*   Training overdue.
    
*   New learning recommendation.
    
*   Assessment available.
    
*   Assessment result released.
    
*   Assignment reviewed.
    
*   Assignment returned.
    
*   Course completed.
    
*   Certificate issued.
    
*   Certificate expiring.
    
*   Training renewal required.
    

### Manager notifications

*   Direct report assigned mandatory training.
    
*   Employee training overdue.
    
*   Employee completed assigned training.
    
*   Employee failed an assessment where configured.
    
*   Recommended course completed.
    
*   Team training summary where configured.
    

### HR Admin notifications

*   Course enrollment activity.
    
*   Course capacity reached.
    
*   Assignment submission awaiting review.
    
*   Course completion statistics.
    
*   Failed or overdue training.
    
*   Certificate issuance failure.
    
*   Course content or resource errors.
    

Notification rules:

*   Avoid duplicate notifications.
    
*   Respect existing notification preferences.
    
*   Do not send email repeatedly for the same event.
    
*   Use appropriate rate limiting.
    
*   Do not send emails from Demo Viewer.
    
*   Record relevant notification events using the existing system.
    
*   Failed email delivery must not corrupt enrollment or completion records.
    

19\. EMPLOYEE PORTAL UI
=======================

Create a professional Learning Management interface.

Route:

/employee/learning

19.1 Employee learning dashboard
--------------------------------

Display:

*   Total enrolled courses.
    
*   Courses in progress.
    
*   Completed courses.
    
*   Mandatory courses.
    
*   Overdue courses.
    
*   Certificates earned.
    
*   Upcoming deadlines.
    
*   Recommended courses.
    
*   Recently accessed courses.
    
*   Learning progress overview.
    

19.2 Course discovery page
--------------------------

Include:

*   Search bar.
    
*   Category filter.
    
*   Difficulty filter.
    
*   Course type filter.
    
*   Duration filter.
    
*   Language filter.
    
*   Mandatory/optional filter.
    
*   Availability filter.
    
*   Sort by newest.
    
*   Sort by popularity where supported by actual data.
    
*   Sort by duration.
    
*   Sort by rating where sufficient feedback exists.
    

Course cards must display:

*   Course title.
    
*   Description.
    
*   Thumbnail.
    
*   Category.
    
*   Difficulty.
    
*   Duration.
    
*   Instructor.
    
*   Rating where available.
    
*   Enrollment status.
    
*   Mandatory status.
    
*   Certificate availability.
    

19.3 Course detail page
-----------------------

Display:

*   Course overview.
    
*   Learning objectives.
    
*   Skills covered.
    
*   Instructor information.
    
*   Course content.
    
*   Modules and lessons.
    
*   Prerequisites.
    
*   Estimated duration.
    
*   Assessment information.
    
*   Completion criteria.
    
*   Certificate information.
    
*   Enrollment deadline.
    
*   Availability.
    

Provide the appropriate Enrol, Continue, View Results or Completed action based on actual enrollment status.

19.4 My Learning page
---------------------

Include:

*   Assigned courses.
    
*   Enrolled courses.
    
*   In-progress courses.
    
*   Completed courses.
    
*   Overdue courses.
    
*   Expired training.
    
*   Withdrawn courses.
    
*   Certificates.
    

19.5 Learning player
--------------------

Provide:

*   Module navigation.
    
*   Lesson navigation.
    
*   Content display.
    
*   Video playback where supported.
    
*   Document viewing.
    
*   Progress tracking.
    
*   Previous/next navigation.
    
*   Resume learning.
    
*   Assessment entry.
    
*   Completion indicators.
    

19.6 Assessment interface
-------------------------

Provide:

*   Instructions.
    
*   Question navigation.
    
*   Answer selection.
    
*   Timer where applicable.
    
*   Submission confirmation.
    
*   Results when released.
    
*   Retake option when permitted.
    

19.7 Certificate page
---------------------

Provide certificate preview, download and history.

19.8 Feedback page
------------------

Provide a simple, usable course feedback form.

20\. MANAGER PORTAL UI
======================

Route:

/employee/team-learning

Display:

*   Team learning overview.
    
*   Employees assigned training.
    
*   Employees not yet started.
    
*   Employees in progress.
    
*   Employees who completed training.
    
*   Overdue employees.
    
*   Upcoming deadlines.
    
*   Course recommendations.
    

Manager actions:

*   View authorized direct reports.
    
*   Recommend courses.
    
*   Assign training where permitted.
    
*   View employee learning progress.
    
*   View eligible assessment outcomes.
    
*   Review completion status.
    
*   Track development-action-related learning.
    

All team information must be restricted to the manager's current authorized reporting hierarchy.

21\. HR ADMIN PORTAL UI
=======================

Route:

/admin/learning

21.1 HR dashboard
-----------------

Display:

*   Total courses.
    
*   Published courses.
    
*   Draft courses.
    
*   Active enrollments.
    
*   Completed enrollments.
    
*   In-progress enrollments.
    
*   Overdue training.
    
*   Mandatory training completion rate.
    
*   Course completion rate.
    
*   Average assessment score where available.
    
*   Certificates issued.
    
*   Expiring certifications.
    
*   Feedback overview.
    

All figures must be calculated from actual database records.

Do not use hardcoded dashboard numbers.

21.2 Course administration
--------------------------

Provide:

*   Create course.
    
*   Edit course.
    
*   Preview course.
    
*   Publish course.
    
*   Unpublish course.
    
*   Archive course.
    
*   Manage content.
    
*   Manage modules.
    
*   Manage lessons.
    
*   Manage assessments.
    
*   Manage assignments.
    
*   Manage certificates.
    
*   Manage learning paths.
    

21.3 Enrollment administration
------------------------------

Provide:

*   View enrollments.
    
*   Search employees.
    
*   Filter by course.
    
*   Filter by department.
    
*   Filter by designation.
    
*   Filter by enrollment status.
    
*   Assign courses.
    
*   Bulk assign courses.
    
*   Review progress.
    
*   Review results.
    
*   Review submissions.
    
*   Manage eligible enrollment corrections.
    

All bulk actions must be authorized, validated and audited.

21.4 Reports
------------

Provide the reports described in Section 24.

22\. DATABASE DESIGN
====================

Only the following two new Prisma models are permitted.

22.1 Course model
-----------------

Create a Course model using the existing MongoDB and Prisma conventions.

Suggested fields:

*   id
    
*   courseCode
    
*   title
    
*   slug
    
*   shortDescription
    
*   description
    
*   category
    
*   courseType
    
*   difficulty
    
*   language
    
*   instructor
    
*   thumbnailAssetId
    
*   durationMinutes
    
*   learningObjectives
    
*   skills
    
*   tags
    
*   prerequisites
    
*   targetAudience
    
*   modules
    
*   assessments
    
*   assignments
    
*   learningPathConfig
    
*   certificateConfig
    
*   enrollmentConfig
    
*   completionConfig
    
*   renewalConfig
    
*   feedbackConfig
    
*   visibility
    
*   status
    
*   isMandatory
    
*   publishedAt
    
*   availableFrom
    
*   availableUntil
    
*   enrollmentDeadline
    
*   createdById
    
*   updatedById
    
*   createdAt
    
*   updatedAt
    
*   archivedAt
    

Use embedded JSON or arrays for nested content where appropriate.

The actual Prisma field types must follow the existing MongoDB conventions and support Prisma v6.

Do not assume every proposed field must be a standalone database column if the existing schema uses embedded JSON structures.

22.2 CourseEnrollment model
---------------------------

Suggested fields:

*   id
    
*   courseId
    
*   employeeId
    
*   enrollmentSource
    
*   assignedById
    
*   recommendedById
    
*   developmentActionReference
    
*   status
    
*   enrolledAt
    
*   startedAt
    
*   lastAccessedAt
    
*   completedAt
    
*   dueDate
    
*   withdrawnAt
    
*   overdueAt
    
*   progressPercentage
    
*   moduleProgress
    
*   lessonProgress
    
*   assessmentAttempts
    
*   assignmentSubmissions
    
*   finalScore
    
*   completionSnapshot
    
*   certificateData
    
*   feedback
    
*   renewalData
    
*   lastAccessedModuleId
    
*   lastAccessedLessonId
    
*   version
    
*   createdAt
    
*   updatedAt
    

Use embedded arrays and JSON for:

*   Lesson progress.
    
*   Module progress.
    
*   Assessment attempts.
    
*   Assessment answers where appropriate.
    
*   Assignment submission history.
    
*   Feedback.
    
*   Certificate information.
    
*   Completion snapshots.
    
*   Renewal history.
    
*   Relevant workflow history.
    

22.3 Relationships
------------------

CourseEnrollment must reference:

*   Existing Employee.
    
*   Course.
    

Course must reference the existing employee relationship for its creator where supported.

Reuse existing relationships and avoid duplicate employee models.

22.4 Indexes and uniqueness
---------------------------

Create appropriate indexes for:

*   Course code.
    
*   Course status.
    
*   Course category.
    
*   Course publication date.
    
*   Employee enrollment lookup.
    
*   Course enrollment lookup.
    
*   Enrollment status.
    
*   Due date.
    
*   Completion date.
    

Prevent duplicate active enrollment for the same employee and course.

Review MongoDB partial-index and uniqueness limitations before selecting the implementation.

Do not introduce unsafe uniqueness assumptions.

23\. API DESIGN
===============

Implement APIs using the existing route and service architecture.

All protected APIs must enforce:

*   Valid session.
    
*   Active user.
    
*   Server-side RBAC.
    
*   CSRF protection for mutations.
    
*   Input validation.
    
*   Ownership checks.
    
*   Rate limiting.
    
*   Audit logging for sensitive actions.
    
*   Safe error handling.
    

Suggested employee APIs:

*   GET /api/learning/courses
    
*   GET /api/learning/courses/\[id\]
    
*   POST /api/learning/courses/\[id\]/enroll
    
*   GET /api/learning/my-learning
    
*   GET /api/learning/enrollments/\[id\]
    
*   POST /api/learning/enrollments/\[id\]/start
    
*   PATCH /api/learning/enrollments/\[id\]/progress
    
*   POST /api/learning/enrollments/\[id\]/lessons/\[lessonId\]/complete
    
*   POST /api/learning/enrollments/\[id\]/assessments/\[assessmentId\]/submit
    
*   POST /api/learning/enrollments/\[id\]/assignments/\[assignmentId\]/submit
    
*   POST /api/learning/enrollments/\[id\]/feedback
    
*   GET /api/learning/enrollments/\[id\]/certificate
    

Suggested manager APIs:

*   GET /api/learning/team
    
*   GET /api/learning/team/\[employeeId\]
    
*   POST /api/learning/recommendations
    
*   POST /api/learning/team/assign
    

Suggested HR Admin APIs:

*   GET /api/admin/learning/courses
    
*   POST /api/admin/learning/courses
    
*   GET /api/admin/learning/courses/\[id\]
    
*   PATCH /api/admin/learning/courses/\[id\]
    
*   POST /api/admin/learning/courses/\[id\]/publish
    
*   POST /api/admin/learning/courses/\[id\]/unpublish
    
*   POST /api/admin/learning/courses/\[id\]/archive
    
*   POST /api/admin/learning/assignments
    
*   GET /api/admin/learning/enrollments
    
*   GET /api/admin/learning/enrollments/\[id\]
    
*   PATCH /api/admin/learning/enrollments/\[id\]
    
*   POST /api/admin/learning/enrollments/bulk-assign
    
*   GET /api/admin/learning/reports
    
*   GET /api/admin/learning/reports/export
    
*   GET /api/admin/learning/feedback
    
*   POST /api/admin/learning/certificates/\[id\]/revoke
    

These are suggested endpoint responsibilities. Adapt paths to the existing conventions and avoid duplicate routes or unnecessary API proliferation.

Never trust an employee ID, manager ID, role, score, completion status, certificate status or permission supplied by the client.

24\. REPORTS AND ANALYTICS
==========================

HR Admin must have access to meaningful reports.

Required reports:

1.  Course catalog report.
    
2.  Course enrollment report.
    
3.  Employee learning history.
    
4.  Mandatory training report.
    
5.  Course completion report.
    
6.  Overdue training report.
    
7.  Department-wise learning report.
    
8.  Designation-wise learning report.
    
9.  Assessment results report.
    
10.  Assignment completion report.
    
11.  Certificate issuance report.
    
12.  Certificate expiry report.
    
13.  Course feedback report.
    
14.  Learning path completion report.
    
15.  Manager/team learning report.
    
16.  Course popularity report.
    
17.  Learning progress report.
    
18.  Renewal and compliance report.
    

Report filters:

*   Date range.
    
*   Course.
    
*   Course category.
    
*   Department.
    
*   Designation.
    
*   Employee.
    
*   Manager.
    
*   Enrollment status.
    
*   Mandatory/optional.
    
*   Completion status.
    
*   Certificate status.
    

Reports must use database-backed data.

Support pagination and efficient queries.

24.1 Export
-----------

Support CSV export where appropriate.

CSV requirements:

*   Prevent formula injection.
    
*   Escape values correctly.
    
*   Use appropriate encoding.
    
*   Respect report filters.
    
*   Respect RBAC.
    
*   Avoid exporting unauthorized employee information.
    
*   Do not expose private assessment answers unnecessarily.
    

25\. SEARCH, FILTERS AND PAGINATION
===================================

Implement search and filtering across course catalog and administration.

Search should support:

*   Course title.
    
*   Course code.
    
*   Description.
    
*   Category.
    
*   Instructor.
    
*   Skills.
    
*   Tags.
    

Filters should work together.

Pagination must be server-side for large datasets.

Sorting must use a server-side allowlist.

Do not retrieve the entire employee/course database into the browser.

26\. SECURITY AND DATA PRIVACY
==============================

Security is mandatory.

26.1 Authentication
-------------------

Reuse the existing authentication architecture:

*   HttpOnly session cookie.
    
*   Existing JWT verification.
    
*   Existing tokenVersion revocation.
    
*   Existing UserSession validation.
    
*   Active account verification.
    

26.2 Authorization
------------------

Enforce role and ownership checks on every protected route.

Do not rely on hiding buttons or menu items.

26.3 Assessment security
------------------------

*   Correct answers must remain server-side.
    
*   Do not expose answer keys in course discovery APIs.
    
*   Enforce attempt limits server-side.
    
*   Enforce assessment deadlines server-side.
    
*   Prevent duplicate submissions.
    
*   Prevent unauthorized score modification.
    
*   Protect historical attempts.
    

26.4 File security
------------------

*   Reuse FileAsset.
    
*   Use private object storage.
    
*   Use signed URLs.
    
*   Validate ownership and course access before issuing a URL.
    
*   Prevent public exposure of private resources.
    
*   Do not store secrets in source code.
    

26.5 Data privacy
-----------------

*   Employees see their own learning records.
    
*   Managers see only authorized direct reports.
    
*   HR Admin sees authorized organizational learning records.
    
*   Finance Admin and IT Admin cannot access HR learning administration.
    
*   Demo Viewer sees only isolated demo records.
    
*   Protect personal assessment answers and submissions.
    
*   Avoid exposing confidential performance review information through Stage 7 integration.
    

26.6 Audit logging
------------------

Use the existing append-only AuditLog.

Audit important actions:

*   Course created.
    
*   Course updated.
    
*   Course published.
    
*   Course unpublished.
    
*   Course archived.
    
*   Course assignment.
    
*   Bulk assignment.
    
*   Enrollment correction.
    
*   Assessment configuration change.
    
*   Manual assessment evaluation.
    
*   Assignment review.
    
*   Certificate issuance.
    
*   Certificate revocation.
    
*   Renewal configuration change.
    
*   Learning resource upload or deletion.
    
*   Privileged access and administrative changes.
    

Audit records must not be editable through ordinary application APIs.

27\. CONCURRENCY AND DATA INTEGRITY
===================================

Handle concurrent requests safely.

Important cases:

*   Two employees trying to occupy the final course seat.
    
*   Duplicate enrollment requests.
    
*   Multiple assessment submission requests.
    
*   Simultaneous progress updates.
    
*   Concurrent assignment reviews.
    
*   Certificate issuance requests.
    
*   Course edits while employees are actively enrolled.
    
*   Renewal processing.
    
*   Bulk enrollment operations.
    

Use atomic operations, optimistic concurrency or appropriate transaction patterns supported by the existing MongoDB deployment.

Do not assume MongoDB transaction support without verifying the actual Atlas deployment configuration.

Use version checks where needed.

Return appropriate conflict responses instead of silently overwriting data.

28\. PERFORMANCE AND SCALABILITY
================================

The module must support organizational growth.

Requirements:

*   Server-side pagination.
    
*   Indexed queries.
    
*   Efficient aggregation.
    
*   Avoid N+1 database queries.
    
*   Avoid loading all course materials into one request.
    
*   Avoid unnecessarily large embedded documents.
    
*   Limit assessment payload sizes.
    
*   Paginate enrollment reports.
    
*   Use efficient bulk operations.
    
*   Avoid repeated calculations for every dashboard render.
    
*   Validate file-size limits.
    
*   Keep API response payloads appropriately small.
    

Because this implementation is restricted to two new models, review embedded-array growth carefully.

Do not allow unbounded assessment attempts, progress history, feedback or submission data to create uncontrolled document growth.

Document any MongoDB document-size or scalability risks and provide a safe strategy within the two-model restriction.

29\. USER EXPERIENCE AND DESIGN REQUIREMENTS
============================================

Follow the existing Employee Portal design system.

Requirements:

*   Consistent typography.
    
*   Consistent spacing.
    
*   Existing color tokens.
    
*   Responsive layouts.
    
*   Professional cards and tables.
    
*   Clear status indicators.
    
*   Loading states.
    
*   Empty states.
    
*   Error states.
    
*   Success feedback.
    
*   Confirmation dialogs for sensitive actions.
    
*   Form validation.
    
*   Accessible controls.
    
*   Mobile-friendly course player.
    
*   Consistent navigation.
    

Do not introduce a completely different design language.

Do not use static or hardcoded course data in production pages.

Every displayed number must come from actual records or a clearly identified empty state.

Every visible action must perform its advertised function.

30\. NAVIGATION AND DASHBOARD INTEGRATION
=========================================

Employee sidebar:

*   Learning.
    
*   My Learning.
    
*   Certificates.
    

Manager sidebar:

*   Team Learning.
    
*   Learning Recommendations.
    

Admin sidebar:

*   Learning Management.
    
*   Courses.
    
*   Enrollments.
    
*   Assignments and Reviews.
    
*   Reports.
    

Only show links to roles that are authorized.

Direct URL access must also be protected.

Ensure dashboard cards and navigation routes work for the correct roles.

31\. ERROR HANDLING
===================

Handle:

*   Course not found.
    
*   Course unpublished.
    
*   Course archived.
    
*   Enrollment already exists.
    
*   Enrollment not permitted.
    
*   Enrollment capacity reached.
    
*   Course deadline expired.
    
*   Missing prerequisite.
    
*   Invalid assessment.
    
*   Assessment deadline exceeded.
    
*   Attempt limit reached.
    
*   Invalid assignment submission.
    
*   Unauthorized certificate access.
    
*   Expired certificate.
    
*   Missing learning resource.
    
*   Storage provider unavailable.
    
*   Concurrent modification.
    
*   Invalid employee or course reference.
    
*   Unauthorized manager access.
    
*   Database failure.
    

Return safe and consistent error messages.

Do not expose stack traces, database internals, secrets or private employee information.

32\. TESTING REQUIREMENTS
=========================

Create a comprehensive Learning Management test suite.

32.1 Course management tests
----------------------------

*   Create course.
    
*   Update course.
    
*   Publish course.
    
*   Unpublish course.
    
*   Archive course.
    
*   Invalid course validation.
    
*   Duplicate course code.
    
*   Unauthorized course modification.
    

32.2 Enrollment tests
---------------------

*   Employee self-enrollment.
    
*   HR assignment.
    
*   Manager recommendation.
    
*   Duplicate enrollment prevention.
    
*   Enrollment eligibility.
    
*   Capacity limits.
    
*   Concurrent enrollment.
    
*   Withdrawal.
    
*   Enrollment status transitions.
    

32.3 Learning content tests
---------------------------

*   Module access.
    
*   Lesson navigation.
    
*   Lesson completion.
    
*   Resource authorization.
    
*   Progress calculation.
    
*   Resume learning.
    

32.4 Assessment tests
---------------------

*   Single-choice scoring.
    
*   Multiple-choice scoring.
    
*   True/False scoring.
    
*   Multiple-select scoring.
    
*   Passing criteria.
    
*   Failing criteria.
    
*   Attempt restrictions.
    
*   Retakes.
    
*   Time limits.
    
*   Duplicate submission.
    
*   Correct-answer privacy.
    
*   Manual evaluation.
    

32.5 Assignment tests
---------------------

*   Submission.
    
*   Resubmission.
    
*   Review.
    
*   Return for correction.
    
*   Acceptance.
    
*   Rejection.
    
*   File ownership.
    
*   Unauthorized submission access.
    

32.6 Completion and certificate tests
-------------------------------------

*   Course completion.
    
*   Incomplete mandatory lesson.
    
*   Failed assessment.
    
*   Missing assignment.
    
*   Certificate issuance.
    
*   Duplicate certificate prevention.
    
*   Certificate download authorization.
    
*   Certificate revocation.
    
*   Renewal and expiry.
    

32.7 Role and privacy tests
---------------------------

Test every role:

*   EMPLOYEE.
    
*   MANAGER.
    
*   HR\_ADMIN.
    
*   FINANCE\_ADMIN.
    
*   IT\_ADMIN.
    
*   SUPER\_ADMIN.
    
*   DEMO\_VIEWER.
    

Verify both UI access and direct API access.

32.8 Stage 7 integration tests
------------------------------

*   Development action recommends a course.
    
*   Course enrollment is associated correctly.
    
*   Learning progress updates the correct development action.
    
*   Completion is reflected correctly.
    
*   Unauthorized users cannot access performance review data.
    
*   Existing Stage 7 workflows continue to work.
    

32.9 Regression tests
---------------------

Run existing tests for:

*   Authentication.
    
*   RBAC.
    
*   Leave.
    
*   Attendance.
    
*   Payroll.
    
*   Travel and Expenses.
    
*   Performance Management.
    
*   Shared dashboards.
    
*   Notifications.
    
*   File storage.
    
*   Audit logging.
    

Do not weaken or delete existing tests to make the new tests pass.

32.10 Test classification
-------------------------

Clearly distinguish:

*   Unit tests.
    
*   Mocked Prisma tests.
    
*   API integration tests.
    
*   Live MongoDB tests.
    
*   UI tests.
    
*   End-to-end tests.
    

Never claim that mocked Prisma tests prove live MongoDB transaction or database behavior.

33\. ACCEPTANCE CRITERIA
========================

Stage 8 is acceptable only when:

1.  Course creation and management work.
    
2.  Course publishing and archiving work.
    
3.  Employees can browse and enrol in eligible courses.
    
4.  HR can assign mandatory and optional training.
    
5.  Managers can monitor authorized direct reports.
    
6.  Learning content is accessible securely.
    
7.  Lessons and modules work.
    
8.  Assessments work.
    
9.  Assignment submissions and reviews work.
    
10.  Progress tracking is accurate.
    
11.  Completion conditions are enforced.
    
12.  Certificates work.
    
13.  Feedback works.
    
14.  Learning paths work.
    
15.  Renewal and expiry workflows work.
    
16.  Stage 7 integration works.
    
17.  Notifications work.
    
18.  Reports and exports work.
    
19.  All roles are correctly restricted.
    
20.  Demo Viewer remains isolated.
    
21.  Audit logging works.
    
22.  File storage uses the existing secure infrastructure.
    
23.  No existing module is broken.
    
24.  All tests pass.
    
25.  Prisma validation succeeds.
    
26.  Prisma Client generation succeeds.
    
27.  Production build succeeds.
    
28.  No unauthorized database operation has been performed.
    

34\. IMPLEMENTATION EXECUTION INSTRUCTIONS
==========================================

Before coding:

1.  Read the entire existing Prisma schema.
    
2.  Read the Stage 1 authentication, session and RBAC implementation.
    
3.  Inspect the existing FileAsset model and file-storage service.
    
4.  Inspect the notification and audit infrastructure.
    
5.  Inspect existing Employee and Manager dashboard conventions.
    
6.  Inspect Stage 7 Performance Management development actions.
    
7.  Inspect existing service and API route patterns.
    
8.  Inspect the existing design system.
    
9.  Identify reusable components and avoid duplication.
    
10.  Prepare a requirements-to-implementation mapping.
    

Then implement the complete Stage 8 module.

Do not stop after creating the database schema.

Do not stop after creating APIs.

Do not stop after creating frontend pages.

Complete the full employee, manager and HR Admin workflows.

Do not create fake buttons or placeholder functionality.

Do not use hardcoded production data.

Do not weaken existing authentication or authorization.

Do not introduce new Prisma models beyond Course and CourseEnrollment.

Do not modify unrelated modules except where required for legitimate integration.

Do not run database push, migrations, reset, seed or production writes without explicit approval.

35\. FINAL IMPLEMENTATION REPORT
================================

After implementation, provide a clear report containing:

1.  Files created.
    
2.  Files modified.
    
3.  New Prisma models added.
    
4.  Existing models referenced.
    
5.  Schema changes.
    
6.  Course management features.
    
7.  Enrollment workflows.
    
8.  Learning content implementation.
    
9.  Assessment implementation.
    
10.  Assignment implementation.
    
11.  Progress and completion implementation.
    
12.  Certificate implementation.
    
13.  Learning path implementation.
    
14.  Renewal and expiry implementation.
    
15.  Stage 7 integration.
    
16.  Employee UI implementation.
    
17.  Manager UI implementation.
    
18.  HR Admin UI implementation.
    
19.  API endpoints.
    
20.  Role and permission enforcement.
    
21.  File-storage implementation.
    
22.  Notifications and audit logging.
    
23.  Reports and exports.
    
24.  Tests created and results.
    
25.  Existing regression tests and results.
    
26.  Prisma validation result.
    
27.  Prisma generation result.
    
28.  Production build result.
    
29.  Known limitations.
    
30.  Outstanding production prerequisites.
    

For every verification step, provide the actual command and exit status.

Clearly identify features as:

*   COMPLETE.
    
*   PARTIAL.
    
*   NOT IMPLEMENTED.
    
*   BLOCKED.
    
*   NOT VERIFIED.
    

Do not mark a feature complete merely because its UI exists.

Do not claim live database verification if only mocked tests were executed.

Do not claim production readiness when database synchronization, storage configuration or other operational prerequisites remain incomplete.

**Final objective:** Deliver a complete, secure, maintainable and fully integrated Learning Management module that works within the existing Employee Portal architecture, respects all established role restrictions, uses only the two permitted new Prisma models, and integrates correctly with Stage 7 Performance Management.