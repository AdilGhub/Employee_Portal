STAGE 9 — EMPLOYEE ENGAGEMENT MANAGEMENT
========================================

Complete Functional, Technical and Implementation Specification
---------------------------------------------------------------

**Project:** Employee Portal / HRMS**Stage:** 9**Module:** Employee Engagement Management**Status:** To be implemented**Technology:** Next.js 16 App Router, JavaScript, MongoDB Atlas, Prisma ORM v6**Architecture:** Existing Employee Portal architecture**Portals:** Employee Portal, Manager Portal and Admin Portal

1\. PROJECT OBJECTIVE
=====================

Implement a complete Employee Engagement Management System within the existing Employee Portal.

The purpose of this module is to improve employee satisfaction, workplace culture, communication, recognition, participation, employee feedback and organizational engagement.

The module must allow employees to:

*   Appreciate and recognize colleagues.
    
*   Receive recognition and digital badges.
    
*   Earn points for eligible achievements.
    
*   Participate in surveys.
    
*   Vote in polls.
    
*   Respond to eNPS surveys.
    
*   Participate in pulse surveys.
    
*   Submit suggestions and ideas.
    
*   View company announcements.
    
*   Celebrate birthdays and work anniversaries.
    
*   Participate in company events.
    
*   Track personal engagement activities.
    
*   View their recognition and achievement history.
    

Managers must be able to:

*   Recognize team members.
    
*   Monitor permitted team engagement information.
    
*   Participate in surveys and polls.
    
*   Review suggestions assigned to them.
    
*   Organize permitted team activities.
    
*   Support engagement improvement initiatives.
    

HR Admin must be able to:

*   Manage recognition programs.
    
*   Configure badges, points and rewards.
    
*   Create surveys and polls.
    
*   Manage eNPS and pulse surveys.
    
*   Analyze employee feedback.
    
*   Manage announcements.
    
*   Organize company events.
    
*   Manage employee celebrations.
    
*   Review suggestions.
    
*   Create engagement improvement action plans.
    
*   Generate organization-wide engagement reports.
    

Super Admin must have full system-level access.

The module must be a real, database-backed system. It must not be a collection of static dashboard cards or non-functional buttons.

2\. NON-NEGOTIABLE PROJECT CONSTRAINTS
======================================

2.1 Existing architecture
-------------------------

Reuse the existing project architecture:

*   Next.js 16 App Router.
    
*   JavaScript only.
    
*   MongoDB Atlas.
    
*   Prisma ORM v6.
    
*   Existing authentication.
    
*   Existing session management.
    
*   Existing RBAC.
    
*   Existing CSRF protection.
    
*   Existing rate limiting.
    
*   Existing AuditLog.
    
*   Existing notification infrastructure.
    
*   Existing email infrastructure.
    
*   Existing FileAsset and private storage infrastructure.
    
*   Existing Employee and Department relationships.
    
*   Existing design system.
    
*   Existing dashboard layouts.
    
*   Existing shared UI components.
    

Do not introduce another authentication system, backend, database connection, notification system or independent design system.

2.2 Existing nine business modules
----------------------------------

Preserve the existing nine business modules.

Stage 9 is Employee Engagement Management.

Do not create another business module or change the existing stage roadmap.

2.3 Database inspection
-----------------------

Before designing the database:

1.  Inspect the complete Prisma schema.
    
2.  Identify existing reusable models.
    
3.  Identify existing Employee, Department, notification, audit and FileAsset relationships.
    
4.  Inspect MongoDB-specific Prisma conventions.
    
5.  Identify existing fields that can be reused.
    
6.  Avoid duplicate models and duplicate functionality.
    
7.  Design the minimum additional schema needed for a complete implementation.
    

Do not introduce unnecessary models simply to represent every screen or feature.

Use embedded JSON or arrays only when appropriate and when document growth remains controlled.

Use separate models for independently queried records, large collections, voting records, responses or historical records where appropriate.

Document the final schema design and justify important database decisions.

2.4 Database safety
-------------------

*   Do not run prisma db push.
    
*   Do not run database migrations without explicit approval.
    
*   Do not reset any database.
    
*   Do not delete existing records.
    
*   Do not seed data.
    
*   Do not perform production writes.
    
*   Do not change existing production data.
    
*   Prisma validation and generation are permitted.
    
*   Report schema changes requiring deployment.
    
*   Database synchronization requires separate explicit approval.
    

3\. USER ROLES AND PERMISSIONS
==============================

The application contains these roles:

*   EMPLOYEE
    
*   MANAGER
    
*   HR\_ADMIN
    
*   FINANCE\_ADMIN
    
*   IT\_ADMIN
    
*   SUPER\_ADMIN
    
*   DEMO\_VIEWER
    

All authorization must be enforced on the server.

Hiding buttons or sidebar links is not sufficient.

3.1 EMPLOYEE
------------

Employees must be able to:

*   View their engagement dashboard.
    
*   Send recognition to eligible colleagues.
    
*   Receive recognition.
    
*   View their badges.
    
*   View earned points.
    
*   View eligible rewards.
    
*   Participate in surveys.
    
*   Vote in polls.
    
*   Participate in eNPS surveys.
    
*   Participate in pulse surveys.
    
*   Submit suggestions.
    
*   View suggestion status where permitted.
    
*   View announcements.
    
*   React to announcements where enabled.
    
*   View celebrations.
    
*   Register for events.
    
*   Cancel event registrations where permitted.
    
*   Submit event feedback.
    
*   View their own participation history.
    
*   Manage applicable engagement privacy preferences.
    

Employees must not:

*   Configure company-wide recognition rules.
    
*   Change their own points or badges.
    
*   Change survey results.
    
*   View confidential individual responses.
    
*   View another employee's private survey answers.
    
*   Change another employee's recognition records.
    
*   Access HR-only analytics.
    

3.2 MANAGER
-----------

Managers must be able to:

*   Access their own engagement dashboard.
    
*   Recognize authorized team members.
    
*   View recognition received by their team where permitted.
    
*   Award configured badges where authorized.
    
*   View team-level engagement summaries.
    
*   Participate in surveys and polls.
    
*   Review suggestions assigned to them.
    
*   Update assigned suggestion actions.
    
*   Create permitted team events or activities if HR enables this permission.
    
*   Encourage team participation.
    
*   View permitted team engagement reports.
    

Managers must not:

*   View confidential individual anonymous survey responses.
    
*   Access unrelated departments.
    
*   Change organization-wide survey configurations.
    
*   Modify HR engagement policies.
    
*   Change points or badge rules.
    
*   Access organization-wide confidential HR analytics unless explicitly authorized.
    

Team access must follow the current authorized reporting hierarchy.

3.3 HR\_ADMIN
-------------

HR Admin is the primary administrator of Employee Engagement.

HR Admin must be able to:

*   Configure recognition categories.
    
*   Configure badges.
    
*   Configure points.
    
*   Configure reward policies.
    
*   Manage recognition moderation.
    
*   Create and manage surveys.
    
*   Create and manage polls.
    
*   Configure eNPS surveys.
    
*   Configure pulse surveys.
    
*   View aggregated survey results.
    
*   Manage anonymous response settings.
    
*   Create announcements.
    
*   Manage birthdays and work anniversaries.
    
*   Create company events.
    
*   Manage event registrations.
    
*   Review suggestions.
    
*   Assign suggestions to responsible people.
    
*   Create engagement action plans.
    
*   Manage engagement reports.
    
*   Export authorized reports.
    
*   Configure participation reminders.
    
*   Manage employee engagement settings.
    
*   Review audit history.
    

HR Admin must not gain access to payroll, salary, bank or tax information through this module.

HR Admin must not be able to change performance ratings through recognition or engagement features.

3.4 FINANCE\_ADMIN
------------------

*   No engagement administration access by default.
    
*   No access to confidential employee survey responses.
    
*   No recognition configuration access.
    
*   No survey administration access.
    
*   No HR engagement reporting access by default.
    

3.5 IT\_ADMIN
-------------

*   No engagement administration access by default.
    
*   No access to confidential employee feedback.
    
*   No survey administration access.
    
*   No recognition administration access.
    

3.6 SUPER\_ADMIN
----------------

Super Admin must have full access.

Must be able to:

*   Manage all engagement configurations.
    
*   Access all authorized engagement administration pages.
    
*   Review audit history.
    
*   Investigate system-level problems.
    
*   Correct authorized records using audited operations.
    
*   Manage privileged settings.
    

All sensitive actions must be audited.

3.7 DEMO\_VIEWER
----------------

Demo Viewer must remain isolated from real employee data.

*   Read-only access.
    
*   Only isolated demonstration records.
    
*   No real recognition submissions.
    
*   No real survey submissions.
    
*   No real poll votes.
    
*   No real event registrations.
    
*   No real email or notification delivery.
    
*   No changes to actual employee engagement records.
    
*   No access to production engagement analytics.
    

4\. EMPLOYEE RECOGNITION SYSTEM
===============================

Recognition allows employees and authorized managers to appreciate the contributions of colleagues.

4.1 Recognition types
---------------------

Support:

1.  Employee-to-employee recognition.
    
2.  Manager-to-employee recognition.
    
3.  HR-to-employee recognition.
    
4.  Team recognition.
    
5.  Department recognition.
    
6.  Project achievement recognition.
    
7.  Special company recognition.
    

4.2 Recognition categories
--------------------------

HR Admin must be able to configure categories such as:

*   Teamwork.
    
*   Leadership.
    
*   Innovation.
    
*   Problem-solving.
    
*   Customer service.
    
*   Mentorship.
    
*   Collaboration.
    
*   Ownership.
    
*   Reliability.
    
*   Learning and development.
    
*   Going the extra mile.
    
*   Positive attitude.
    
*   Company values.
    
*   Outstanding contribution.
    

Categories must be configurable rather than hardcoded.

4.3 Recognition submission
--------------------------

An authorized employee should be able to:

*   Select a colleague.
    
*   Select a recognition category.
    
*   Enter an appreciation message.
    
*   Attach an optional image or supporting document where permitted.
    
*   Select public or private recognition if policy allows.
    
*   Submit recognition.
    

The system must validate:

*   Recognizer account is active.
    
*   Recipient account is active.
    
*   Recipient is eligible.
    
*   Recognition category is active.
    
*   Message is within configured limits.
    
*   Submission is not duplicated by accidental repeated requests.
    
*   User has permission to use the selected recognition type.
    

Employees must not impersonate other employees.

4.4 Recognition visibility
--------------------------

Support:

*   Public recognition feed.
    
*   Private recognition.
    
*   Recipient-only recognition.
    
*   Manager-visible recognition.
    
*   HR-visible moderation records.
    

Visibility must be determined by server-side rules.

Do not expose private recognition through public APIs.

4.5 Recognition feed
--------------------

Create an employee recognition feed.

Display:

*   Recognizer.
    
*   Recipient.
    
*   Recognition category.
    
*   Appreciation message.
    
*   Date.
    
*   Badge where applicable.
    
*   Permitted reactions.
    
*   Comments if enabled.
    

Support:

*   Pagination.
    
*   Search.
    
*   Category filtering.
    
*   Date filtering.
    
*   Department filtering where authorized.
    
*   Like reactions.
    
*   Celebration reactions.
    
*   Comments where enabled.
    

Implement moderation for inappropriate content.

HR Admin must be able to hide or remove content according to policy while preserving an audit record.

4.6 Recognition limits and controls
-----------------------------------

Allow HR to configure:

*   Recognition submission limits.
    
*   Daily or monthly limits if required.
    
*   Eligible recognition categories.
    
*   Public/private visibility.
    
*   Whether self-recognition is permitted.
    
*   Whether manager approval is required.
    
*   Whether recognition awards points.
    
*   Whether recognition earns badges.
    

Do not create an unrestricted points-generating system that employees can exploit.

5\. BADGES AND ACHIEVEMENT SYSTEM
=================================

Badges are digital awards that represent employee achievements.

5.1 Default badge examples
--------------------------

The following are suggested initial badge categories, not mandatory hardcoded awards.

BadgeExample eligibilityTeam PlayerConsistent collaborationInnovation StarApproved useful ideaProblem SolverRecognized problem-solvingQuick LearnerLearning milestoneAttendance ChampionMeets approved attendance criteriaCustomer HeroPositive customer contributionMentor BadgeMentors colleaguesLeadership StarRecognized leadershipCulture ChampionDemonstrates company valuesMilestone AchieverReaches a work milestone

HR must be able to create custom badges.

5.2 Badge configuration
-----------------------

HR Admin must be able to configure:

*   Badge name.
    
*   Description.
    
*   Badge image/icon.
    
*   Category.
    
*   Eligibility criteria.
    
*   Automatic or manual awarding.
    
*   Awarding roles.
    
*   Points associated with the badge if applicable.
    
*   Award frequency.
    
*   Active/inactive status.
    
*   Expiry rules if required.
    
*   Visibility.
    

5.3 Badge awarding
------------------

Support:

*   Automatic badge awarding based on verified events.
    
*   Manager-awarded badges.
    
*   HR-awarded badges.
    
*   Special campaign badges.
    

Automatic awarding must use verified backend events.

Examples:

*   Learning milestone from Stage 8.
    
*   Approved attendance milestone from Stage 4.
    
*   Completed service or company milestone.
    
*   Approved recognition achievement.
    

Never award badges based only on client-submitted values.

5.4 Badge history
-----------------

Maintain:

*   Badge identifier.
    
*   Employee identifier.
    
*   Awarding source.
    
*   Awarding person where applicable.
    
*   Reason.
    
*   Award timestamp.
    
*   Related event or achievement reference.
    
*   Revocation status.
    
*   Revocation reason if applicable.
    

Do not delete historical badge awards when a badge is deactivated.

6\. POINTS, LEADERBOARDS AND REWARDS
====================================

6.1 Points system
-----------------

HR Admin may enable or disable the points system.

Points can be earned through approved activities such as:

*   Receiving recognition.
    
*   Earning badges.
    
*   Completing approved engagement campaigns.
    
*   Participating in configured activities.
    
*   Other HR-configured eligible achievements.
    

Do not reward employees merely for repeatedly submitting low-quality recognition or meaningless responses.

6.2 Point configuration
-----------------------

HR Admin must be able to configure:

*   Points per eligible event.
    
*   Maximum points per period.
    
*   Eligibility conditions.
    
*   Award frequency.
    
*   Campaign dates.
    
*   Point expiry where applicable.
    
*   Reversal rules.
    
*   Maximum reward redemption limits if rewards are enabled.
    

Point values must be configurable.

Do not hardcode universal point values.

6.3 Point integrity
-------------------

Points must be earned through trusted server-side operations.

Employees must not be able to:

*   Change their points.
    
*   Award points to themselves.
    
*   Modify point transactions.
    
*   Submit arbitrary point values.
    
*   Repeat the same event to generate unlimited points.
    

Every point award and reversal must have a traceable reason.

If points are implemented, maintain a reliable transaction history rather than only storing a mutable total.

6.4 Leaderboards
----------------

Support optional leaderboards:

*   Organization-wide.
    
*   Department-wise.
    
*   Monthly.
    
*   Quarterly.
    
*   Annual.
    
*   Recognition-based.
    
*   Badge-based.
    
*   Points-based.
    

HR must be able to disable leaderboards.

Privacy controls must prevent unwanted exposure.

Do not publish employee rankings automatically without an approved policy.

Provide fair participation rules and avoid rewarding only employees who have more opportunities for visibility.

6.5 Rewards
-----------

If the organization enables rewards, support configurable non-financial and approved reward catalogs.

Examples:

*   Recognition certificates.
    
*   Company merchandise.
    
*   Learning opportunities.
    
*   Additional approved privileges.
    
*   Gift vouchers where company policy permits.
    

Rewards must have:

*   Name.
    
*   Description.
    
*   Eligibility.
    
*   Required points if applicable.
    
*   Availability.
    
*   Redemption limit.
    
*   Approval requirement.
    
*   Redemption status.
    
*   Expiry rules.
    

Do not automatically process payments or purchases.

Any monetary reward must require an explicitly configured and authorized workflow.

Finance Admin must not gain general engagement administration access merely because a reward has financial value. Any required finance integration must be narrowly scoped and separately authorized.

7\. EMPLOYEE SURVEY MANAGEMENT
==============================

Surveys allow HR to collect detailed employee feedback.

7.1 Survey creation
-------------------

HR Admin must be able to create surveys with:

*   Survey title.
    
*   Description.
    
*   Purpose.
    
*   Survey category.
    
*   Target audience.
    
*   Start date.
    
*   End date.
    
*   Questions.
    
*   Question order.
    
*   Instructions.
    
*   Required/optional questions.
    
*   Anonymous or identified response mode.
    
*   Response limits.
    
*   Survey status.
    
*   Reminder schedule.
    
*   Result visibility rules.
    

7.2 Survey question types
-------------------------

Support:

*   Single choice.
    
*   Multiple choice.
    
*   Yes/No.
    
*   Rating scale.
    
*   Numeric scale.
    
*   Text response.
    
*   Long-form response.
    
*   Multiple-select.
    
*   Matrix questions where practical.
    

Each question must support appropriate validation.

7.3 Survey categories
---------------------

Examples:

*   Employee satisfaction.
    
*   Workplace culture.
    
*   Manager effectiveness.
    
*   Work-life balance.
    
*   Communication.
    
*   Career development.
    
*   Employee benefits.
    
*   Work environment.
    
*   Leadership feedback.
    
*   Onboarding feedback.
    
*   Exit feedback where appropriate.
    
*   Training feedback.
    
*   Organizational change feedback.
    

Categories must be configurable.

7.4 Target audience
-------------------

Allow surveys to target:

*   All employees.
    
*   Selected departments.
    
*   Selected designations.
    
*   Selected employee groups.
    
*   Selected locations.
    
*   Selected employment categories.
    
*   Specific eligible employees.
    

Eligibility must be checked on the server.

7.5 Survey participation
------------------------

Employees must be able to:

*   View eligible active surveys.
    
*   Read survey instructions.
    
*   Start a survey.
    
*   Save drafts if enabled.
    
*   Submit responses.
    
*   See submission confirmation.
    
*   View permitted results where enabled.
    

Prevent unauthorized or duplicate submissions according to survey configuration.

7.6 Anonymous surveys
---------------------

Anonymous surveys require special privacy protections.

When a survey is configured as anonymous:

*   Do not expose employee identity alongside individual answers.
    
*   Do not return identifiable response data to ordinary HR report APIs.
    
*   Avoid storing unnecessary identity-response mappings.
    
*   Keep participation tracking separate from response content where technically possible.
    
*   Restrict database and administrative access.
    
*   Do not promise anonymity if the implementation cannot protect it.
    
*   Prevent managers from identifying individual responses.
    
*   Avoid small-group reports that can reveal respondent identity.
    
*   Document the actual anonymity guarantees.
    

If separate participation tracking is necessary, ensure it cannot be used to associate an individual with their response through ordinary application access.

7.7 Survey results
------------------

HR Admin should be able to see:

*   Total eligible employees.
    
*   Total responses.
    
*   Participation percentage.
    
*   Question-wise results.
    
*   Rating distributions.
    
*   Response trends.
    
*   Department-level aggregates where safe.
    
*   Date-wise participation.
    
*   Text feedback with privacy controls.
    

Support charts and downloadable reports.

Do not expose individual anonymous responses.

7.8 Survey lifecycle
--------------------

Support:

*   DRAFT.
    
*   SCHEDULED.
    
*   ACTIVE.
    
*   PAUSED.
    
*   COMPLETED.
    
*   ARCHIVED.
    

Enforce valid transitions.

After completion, preserve historical responses.

Changes to a live survey must not silently alter previously submitted answers or invalidate historical results.

8\. POLL MANAGEMENT
===================

Polls are short voting activities, usually containing one simple question.

8.1 Poll creation
-----------------

HR Admin and explicitly authorized managers may create polls.

Fields:

*   Poll title.
    
*   Poll question.
    
*   Description.
    
*   Answer options.
    
*   Target audience.
    
*   Start date.
    
*   End date.
    
*   Anonymous/identified mode.
    
*   Single-choice or multiple-choice mode.
    
*   Maximum selections.
    
*   Result visibility.
    
*   Poll status.
    

8.2 Voting
----------

Employees must be able to:

*   View active eligible polls.
    
*   Select permitted options.
    
*   Submit their vote.
    
*   View results where allowed.
    
*   View completed polls where configured.
    

8.3 Voting rules
----------------

Support:

*   One vote per employee.
    
*   Multiple selections when enabled.
    
*   Anonymous voting.
    
*   Identified voting.
    
*   Vote editing only if enabled.
    
*   Vote withdrawal only if enabled.
    
*   Voting deadline enforcement.
    
*   Server-side eligibility checks.
    

Prevent:

*   Duplicate voting.
    
*   Voting after poll closure.
    
*   Manipulation of vote totals.
    
*   Unauthorized result access.
    
*   Voting on behalf of another employee.
    

Use atomic or otherwise concurrency-safe vote recording.

8.4 Poll analytics
------------------

Display:

*   Total eligible voters.
    
*   Total votes.
    
*   Participation percentage.
    
*   Option-wise vote count.
    
*   Option-wise percentage.
    
*   Department-wise aggregate where privacy permits.
    
*   Poll history.
    

Anonymous poll results must not expose respondent identities.

9\. eNPS — EMPLOYEE NET PROMOTER SCORE
======================================

eNPS is a specific employee engagement measurement.

It measures how likely employees are to recommend the organization as a place to work.

9.1 Standard eNPS question
--------------------------

Use the standard question:

"On a scale of 0 to 10, how likely are you to recommend this company as a place to work?"

Employees select a score from 0 to 10.

9.2 Employee categories
-----------------------

ScoreCategory0–6Detractors7–8Passives9–10Promoters

9.3 eNPS formula
----------------

eNPS is calculated as:

eNPS = Percentage of Promoters - Percentage of Detractors

Example:

*   Promoters: 60%.
    
*   Passives: 25%.
    
*   Detractors: 15%.
    

eNPS = 60 - 15 = +45.

The result ranges from -100 to +100.

Passives are included in the total response denominator but are not added or subtracted directly in the formula.

9.4 eNPS survey configuration
-----------------------------

HR Admin must be able to configure:

*   Survey title.
    
*   Survey period.
    
*   Target audience.
    
*   Start date.
    
*   End date.
    
*   Anonymous/identified response mode.
    
*   Optional follow-up question.
    
*   Reminder schedule.
    
*   Minimum reporting threshold.
    
*   Result access permissions.
    

9.5 eNPS response
-----------------

Employees must be able to:

*   View the question.
    
*   Select a score from 0 to 10.
    
*   Submit an optional explanation where enabled.
    
*   Receive submission confirmation.
    

Prevent duplicate responses according to the configured survey period and eligibility rules.

9.6 eNPS analytics
------------------

HR Admin must be able to view:

*   Overall eNPS.
    
*   Promoter percentage.
    
*   Passive percentage.
    
*   Detractor percentage.
    
*   Total responses.
    
*   Participation rate.
    
*   Historical trends.
    
*   Period-to-period comparison.
    
*   Department-level aggregates where privacy thresholds permit.
    
*   Location-level aggregates where privacy thresholds permit.
    

Do not display individual employee eNPS scores in organization-wide dashboards unless the survey is explicitly identified and authorized.

9.7 Privacy requirements
------------------------

*   Respect anonymous response settings.
    
*   Enforce minimum group-size thresholds.
    
*   Do not show reports for groups too small to preserve anonymity.
    
*   Do not expose raw anonymous response records.
    
*   Do not allow managers to identify detractors.
    
*   Protect optional text feedback from accidental identity disclosure.
    

eNPS is an organizational measurement, not a direct performance rating of an employee or manager.

10\. PULSE SURVEYS
==================

Pulse surveys are short, recurring surveys that help HR understand employee sentiment regularly.

10.1 Example questions
----------------------

*   How satisfied are you with your current workload?
    
*   Do you receive enough support from your manager?
    
*   How would you rate your work-life balance?
    
*   Do you have the resources needed to perform your work?
    
*   Do you feel valued by your organization?
    

10.2 Configuration
------------------

HR Admin must be able to configure:

*   Pulse survey name.
    
*   Questions.
    
*   Frequency.
    
*   Start date.
    
*   End date.
    
*   Recurrence.
    
*   Target audience.
    
*   Anonymous/identified mode.
    
*   Response deadline.
    
*   Reminder frequency.
    
*   Result visibility.
    

Supported frequencies:

*   Weekly.
    
*   Fortnightly.
    
*   Monthly.
    
*   Quarterly.
    
*   Custom schedule.
    

10.3 Pulse survey operation
---------------------------

The system must:

*   Create or schedule recurring survey instances according to configuration.
    
*   Prevent duplicate instances for the same schedule.
    
*   Track participation per period.
    
*   Preserve previous responses.
    
*   Send reminders.
    
*   Close expired surveys.
    
*   Produce historical trends.
    

Do not overwrite previous pulse survey results when a new period begins.

10.4 Pulse analytics
--------------------

Display:

*   Period-wise participation.
    
*   Rating trends.
    
*   Employee sentiment trends.
    
*   Question-wise comparison.
    
*   Department-level aggregates where safe.
    
*   Historical comparison.
    

11\. EMPLOYEE FEEDBACK AND SUGGESTION MANAGEMENT
================================================

Employees must be able to submit suggestions and workplace improvement ideas.

11.1 Suggestion categories
--------------------------

Examples:

*   Workplace improvements.
    
*   Employee benefits.
    
*   Communication.
    
*   Work environment.
    
*   Team collaboration.
    
*   Technology.
    
*   Productivity.
    
*   Learning and development.
    
*   Employee wellbeing.
    
*   Organizational policies.
    
*   Other.
    

Categories must be configurable.

11.2 Suggestion submission
--------------------------

Employees must be able to:

*   Submit a suggestion.
    
*   Enter a title.
    
*   Describe the idea.
    
*   Select a category.
    
*   Attach supporting documents where allowed.
    
*   Choose identified or anonymous submission where supported.
    
*   View their submission status if identity tracking is permitted.
    

11.3 Suggestion workflow
------------------------

Suggested statuses:

*   SUBMITTED.
    
*   UNDER\_REVIEW.
    
*   NEEDS\_CLARIFICATION.
    
*   ACCEPTED.
    
*   REJECTED.
    
*   IN\_PROGRESS.
    
*   IMPLEMENTED.
    
*   CLOSED.
    

11.4 Suggestion review
----------------------

HR Admin must be able to:

*   View suggestions.
    
*   Categorize suggestions.
    
*   Assign suggestions to responsible managers or departments.
    
*   Request clarification.
    
*   Accept suggestions.
    
*   Reject suggestions with a reason.
    
*   Track implementation.
    
*   Add internal comments.
    
*   Add employee-visible updates.
    
*   Close completed suggestions.
    

Managers may only access suggestions assigned to them or otherwise authorized.

11.5 Suggestion recognition
---------------------------

HR may recognize employees whose suggestions are approved or implemented.

If points or badges are awarded, use the approved recognition policy.

Do not automatically award points for every submission.

11.6 Anonymous suggestions
--------------------------

Where anonymous suggestions are enabled:

*   Do not expose submitter identity.
    
*   Do not reveal identity in manager views.
    
*   Clearly explain the limits of anonymity.
    
*   Avoid including identity metadata in ordinary response payloads.
    
*   Prevent unauthorized access to underlying records.
    

12\. COMPANY ANNOUNCEMENTS AND INTERNAL COMMUNICATION
=====================================================

Create a company communication feature inside Employee Engagement.

12.1 Announcement creation
--------------------------

HR Admin must be able to create announcements with:

*   Title.
    
*   Short summary.
    
*   Detailed content.
    
*   Category.
    
*   Priority.
    
*   Attachments.
    
*   Target audience.
    
*   Publish date.
    
*   Expiry date.
    
*   Scheduled publication.
    
*   Acknowledgement requirement.
    
*   Comment/reaction settings.
    
*   Status.
    

12.2 Announcement categories
----------------------------

Examples:

*   Company news.
    
*   HR updates.
    
*   Holiday announcements.
    
*   Policy changes.
    
*   Office updates.
    
*   Employee benefits.
    
*   Organizational changes.
    
*   Leadership communication.
    
*   Events.
    
*   General notices.
    

12.3 Announcement lifecycle
---------------------------

Support:

*   DRAFT.
    
*   SCHEDULED.
    
*   PUBLISHED.
    
*   EXPIRED.
    
*   ARCHIVED.
    

12.4 Announcement display
-------------------------

Employees should see:

*   Latest announcements.
    
*   Important pinned announcements.
    
*   Priority announcements.
    
*   Targeted announcements.
    
*   Attached documents.
    
*   Publication date.
    
*   Expiry date.
    
*   Acknowledgement status where required.
    

12.5 Acknowledgement tracking
-----------------------------

For announcements requiring acknowledgement:

*   Record eligible employees.
    
*   Record acknowledgement status.
    
*   Record acknowledgement time.
    
*   Allow authorized HR reports.
    
*   Send reminders.
    
*   Prevent duplicate acknowledgements.
    

An acknowledgement must not be treated as proof that an employee agrees with a policy unless the workflow explicitly says so.

12.6 Reactions and comments
---------------------------

Where enabled, employees may:

*   Like announcements.
    
*   React with configured reactions.
    
*   Comment.
    
*   Reply where supported.
    

HR must be able to moderate inappropriate content.

13\. BIRTHDAYS AND WORK ANNIVERSARIES
=====================================

The module must support employee milestone celebrations.

13.1 Supported milestones
-------------------------

*   Employee birthdays.
    
*   First work anniversary.
    
*   Fifth work anniversary.
    
*   Tenth work anniversary.
    
*   Other configurable work anniversaries.
    
*   New employee welcome.
    
*   Promotion celebration where appropriate.
    
*   Retirement or farewell celebrations where configured.
    

13.2 Automatic detection
------------------------

Use existing Employee information where available.

Do not duplicate employee profile data unnecessarily.

The system should identify upcoming milestones using approved employee dates and company timezone settings.

13.3 Employee privacy
---------------------

Employees must have appropriate privacy controls for displaying birthdays and personal milestones.

Do not expose full date-of-birth information unnecessarily.

Support configurable visibility:

*   Organization-wide.
    
*   Department-only.
    
*   Team-only.
    
*   Private.
    

13.4 Celebration features
-------------------------

*   Upcoming birthday list.
    
*   Upcoming anniversary list.
    
*   Monthly celebrations.
    
*   Team celebrations.
    
*   Employee congratulations.
    
*   Recognition integration.
    
*   Celebration notifications.
    

Do not automatically send public birthday announcements to employees who have disabled the relevant visibility.

14\. COMPANY EVENTS AND ACTIVITIES
==================================

HR Admin must be able to organize company events.

14.1 Event categories
---------------------

Examples:

*   Annual day.
    
*   Team outings.
    
*   Sports events.
    
*   Festival celebrations.
    
*   Workshops.
    
*   Team-building activities.
    
*   Volunteering.
    
*   Wellness activities.
    
*   Learning events.
    
*   Company town halls.
    
*   Cultural events.
    
*   Employee appreciation events.
    

14.2 Event creation
-------------------

Fields:

*   Event title.
    
*   Description.
    
*   Category.
    
*   Venue.
    
*   Online meeting link where applicable.
    
*   Date.
    
*   Start time.
    
*   End time.
    
*   Timezone.
    
*   Registration opening.
    
*   Registration deadline.
    
*   Participant capacity.
    
*   Target audience.
    
*   Eligibility.
    
*   Attachments.
    
*   Organizer.
    
*   Event status.
    

14.3 Event registration
-----------------------

Employees must be able to:

*   View available events.
    
*   Register.
    
*   Cancel registration where permitted.
    
*   View registration status.
    
*   Join waitlists where enabled.
    
*   Receive confirmation.
    
*   Receive event reminders.
    
*   Submit event feedback.
    

14.4 Capacity and waitlist
--------------------------

When capacity is configured:

*   Prevent overbooking.
    
*   Use concurrency-safe registration.
    
*   Support waitlists.
    
*   Promote eligible waitlisted employees when seats become available.
    
*   Notify promoted employees.
    
*   Prevent duplicate registrations.
    

14.5 Event attendance
---------------------

Support attendance tracking through authorized event organizers.

Do not automatically treat registration as attendance.

Record actual attendance only through an authorized workflow.

14.6 Event feedback
-------------------

After an event, employees may provide:

*   Overall rating.
    
*   Event organization rating.
    
*   Content rating.
    
*   Suggestions.
    
*   Written feedback.
    

HR should be able to analyze event effectiveness.

15\. ENGAGEMENT ACTION PLANS
============================

This is a critical feature.

Collecting employee feedback is not sufficient. HR must be able to create and track improvement actions.

15.1 Example
------------

Employees report poor communication between departments.

HR should be able to:

1.  Review survey findings.
    
2.  Identify the issue.
    
3.  Create an engagement action.
    
4.  Assign responsibility.
    
5.  Set a due date.
    
6.  Define the expected outcome.
    
7.  Track progress.
    
8.  Record implementation evidence.
    
9.  Close the action.
    
10.  Compare future engagement results.
    

15.2 Action plan fields
-----------------------

*   Action title.
    
*   Description.
    
*   Source survey or feedback reference.
    
*   Category.
    
*   Responsible person.
    
*   Responsible department.
    
*   Priority.
    
*   Due date.
    
*   Expected outcome.
    
*   Status.
    
*   Progress notes.
    
*   Completion evidence.
    
*   Created by.
    
*   Created date.
    
*   Completed date.
    

15.3 Action statuses
--------------------

*   OPEN.
    
*   PLANNED.
    
*   IN\_PROGRESS.
    
*   BLOCKED.
    
*   COMPLETED.
    
*   CANCELLED.
    

15.4 Action plan permissions
----------------------------

*   HR Admin creates and manages organization-level action plans.
    
*   Managers update actions assigned to them.
    
*   Employees view updates where configured.
    
*   Super Admin has full access.
    

Do not expose confidential survey responses while linking action plans to survey findings.

16\. EMPLOYEE ENGAGEMENT DASHBOARD
==================================

Route:

/employee/engagement

The employee dashboard must display:

*   Recognition received.
    
*   Recognition given.
    
*   Earned badges.
    
*   Points balance where enabled.
    
*   Achievement history.
    
*   Available surveys.
    
*   Pending surveys.
    
*   Active polls.
    
*   Upcoming events.
    
*   Upcoming celebrations.
    
*   Recent announcements.
    
*   Suggestions submitted.
    
*   Suggestion status.
    
*   Personal engagement activity.
    

All values must come from actual database records.

17\. MANAGER ENGAGEMENT DASHBOARD
=================================

Route:

/employee/team-engagement

Display:

*   Team recognition activity.
    
*   Recognition received by team members.
    
*   Team badges where visible.
    
*   Eligible team engagement summary.
    
*   Survey participation summaries where permitted.
    
*   Upcoming team events.
    
*   Suggestions assigned to the manager.
    
*   Engagement action plans assigned to the manager.
    
*   Pending team activities.
    

Managers must not see identifiable anonymous survey answers or confidential HR analysis.

18\. HR ADMIN ENGAGEMENT DASHBOARD
==================================

Route:

/admin/engagement

Display:

*   Total eligible employees.
    
*   Recognition given.
    
*   Recognition received.
    
*   Active badges.
    
*   Points awarded where enabled.
    
*   Active surveys.
    
*   Survey response rates.
    
*   Active polls.
    
*   Poll participation.
    
*   Current eNPS.
    
*   Historical eNPS.
    
*   Pulse survey trends.
    
*   Suggestions submitted.
    
*   Suggestions implemented.
    
*   Active announcements.
    
*   Event registrations.
    
*   Event participation.
    
*   Engagement action plans.
    
*   Department-level engagement summaries.
    

Use actual aggregated database data.

Do not hardcode dashboard statistics.

19\. RECOGNITION ADMINISTRATION UI
==================================

Route:

/admin/engagement/recognition

Provide:

*   Recognition feed.
    
*   Recognition categories.
    
*   Badge management.
    
*   Points configuration.
    
*   Reward configuration.
    
*   Recognition moderation.
    
*   Recognition reports.
    
*   Recognition history.
    
*   Badge award history.
    
*   Point transaction history.
    

Every administrative action must be functional and authorized.

20\. SURVEY AND POLL ADMINISTRATION UI
======================================

Routes:

*   /admin/engagement/surveys
    
*   /admin/engagement/polls
    
*   /admin/engagement/enps
    
*   /admin/engagement/pulse-surveys
    

Provide:

*   Create.
    
*   Edit.
    
*   Preview.
    
*   Schedule.
    
*   Publish.
    
*   Pause.
    
*   Close.
    
*   Archive.
    
*   Target audience configuration.
    
*   Question builder.
    
*   Response settings.
    
*   Anonymous settings.
    
*   Reminder configuration.
    
*   Result dashboard.
    
*   Export.
    
*   Historical reports.
    

Do not allow changes to silently alter submitted responses.

21\. SUGGESTION ADMINISTRATION UI
=================================

Route:

/admin/engagement/suggestions

Provide:

*   Suggestion list.
    
*   Search.
    
*   Category filters.
    
*   Status filters.
    
*   Assigned person.
    
*   Priority.
    
*   Suggestion detail.
    
*   Review comments.
    
*   Accept/reject actions.
    
*   Assignment.
    
*   Implementation tracking.
    
*   History.
    

22\. ANNOUNCEMENT ADMINISTRATION UI
===================================

Route:

/admin/engagement/announcements

Provide:

*   Create.
    
*   Edit.
    
*   Preview.
    
*   Schedule.
    
*   Publish.
    
*   Pin.
    
*   Expire.
    
*   Archive.
    
*   Audience targeting.
    
*   Attachments.
    
*   Acknowledgement configuration.
    
*   Acknowledgement reports.
    
*   Reactions and comments moderation.
    

23\. EVENTS ADMINISTRATION UI
=============================

Route:

/admin/engagement/events

Provide:

*   Event creation.
    
*   Event editing.
    
*   Event publishing.
    
*   Registration management.
    
*   Capacity configuration.
    
*   Waitlist management.
    
*   Attendance management.
    
*   Event feedback.
    
*   Event reports.
    

24\. ANALYTICS AND REPORTING
============================

HR Admin must have meaningful engagement reports.

Required reports:

1.  Recognition report.
    
2.  Recognition received report.
    
3.  Recognition given report.
    
4.  Badge distribution report.
    
5.  Badge award history.
    
6.  Points transaction report.
    
7.  Reward redemption report where enabled.
    
8.  Survey participation report.
    
9.  Survey response summary.
    
10.  Survey question analysis.
    
11.  eNPS report.
    
12.  Historical eNPS trends.
    
13.  Pulse survey trend report.
    
14.  Poll participation report.
    
15.  Poll results report.
    
16.  Employee suggestions report.
    
17.  Suggestion implementation report.
    
18.  Announcement acknowledgement report.
    
19.  Announcement engagement report.
    
20.  Birthday and anniversary calendar report.
    
21.  Event registration report.
    
22.  Event attendance report.
    
23.  Event feedback report.
    
24.  Engagement action plan report.
    
25.  Department-wise engagement report.
    
26.  Organization-wide engagement summary.
    

24.1 Filters
------------

Support:

*   Date range.
    
*   Department.
    
*   Designation.
    
*   Location.
    
*   Employee group.
    
*   Recognition category.
    
*   Badge.
    
*   Survey.
    
*   Poll.
    
*   Event.
    
*   Engagement status.
    
*   Action plan status.
    

24.2 Export
-----------

Support authorized CSV exports.

Requirements:

*   Server-side report generation.
    
*   Correct filtering.
    
*   Pagination for large reports.
    
*   CSV formula injection protection.
    
*   Correct escaping.
    
*   No unauthorized personal data.
    
*   No raw anonymous survey data.
    
*   Audit sensitive exports.
    

25\. NOTIFICATIONS AND EMAIL
============================

Reuse existing notification and email infrastructure.

25.1 Employee notifications
---------------------------

Support:

*   Recognition received.
    
*   Badge awarded.
    
*   Points awarded where enabled.
    
*   Reward redemption status.
    
*   New survey available.
    
*   Survey reminder.
    
*   Poll available.
    
*   Poll closing soon.
    
*   eNPS survey available.
    
*   Pulse survey reminder.
    
*   Suggestion status changed.
    
*   New announcement.
    
*   Announcement acknowledgement reminder.
    
*   Birthday and anniversary notification.
    
*   Event invitation.
    
*   Event registration confirmation.
    
*   Event cancellation.
    
*   Event reminder.
    
*   Event waitlist promotion.
    
*   Engagement action update where relevant.
    

25.2 Manager notifications
--------------------------

Support:

*   Team member recognition.
    
*   Badge award.
    
*   Assigned suggestion.
    
*   Engagement action assigned.
    
*   Team event update.
    
*   Configured team engagement reminders.
    

25.3 HR notifications
---------------------

Support:

*   New suggestion submitted.
    
*   Survey closing soon.
    
*   Low survey participation.
    
*   Poll closing.
    
*   Event capacity reached.
    
*   Pending event registrations.
    
*   Action plan overdue.
    
*   Recognition moderation required.
    
*   Failed scheduled announcement.
    
*   Failed notification delivery.
    

25.4 Notification rules
-----------------------

*   Avoid duplicate notifications.
    
*   Respect notification preferences.
    
*   Avoid excessive reminders.
    
*   Use appropriate rate limiting.
    
*   Do not send real notifications from Demo Viewer.
    
*   Failed email delivery must not corrupt the main business operation.
    
*   Use the existing notification system.
    

26\. DATABASE DESIGN
====================

Inspect the existing schema before implementation.

The module may require new models for independently stored records, but must reuse existing shared infrastructure and avoid unnecessary duplication.

Suggested conceptual entities include:

26.1 Recognition
----------------

Stores recognition activity.

Fields may include:

*   ID.
    
*   Recognizer employee reference.
    
*   Recipient employee reference.
    
*   Recognition category reference or embedded category information.
    
*   Message.
    
*   Visibility.
    
*   Recognition source.
    
*   Related achievement reference.
    
*   Moderation status.
    
*   Created timestamp.
    
*   Updated timestamp.
    

26.2 RecognitionCategory
------------------------

Stores configurable recognition categories.

26.3 Badge
----------

Stores badge definitions.

Fields:

*   Name.
    
*   Description.
    
*   Icon/image reference.
    
*   Category.
    
*   Awarding criteria.
    
*   Point value where enabled.
    
*   Active status.
    
*   Created by.
    

26.4 EmployeeBadge
------------------

Stores badge awards.

Fields:

*   Employee reference.
    
*   Badge reference.
    
*   Award reason.
    
*   Award source.
    
*   Awarded by.
    
*   Award timestamp.
    
*   Revocation status.
    
*   Revocation reason.
    

26.5 PointTransaction
---------------------

Stores point awards and reversals.

Fields:

*   Employee reference.
    
*   Transaction type.
    
*   Points.
    
*   Source type.
    
*   Source reference.
    
*   Reason.
    
*   Created by.
    
*   Created timestamp.
    

Do not rely only on a mutable points balance.

26.6 Reward
-----------

Stores approved reward definitions.

26.7 RewardRedemption
---------------------

Stores employee reward redemption requests and status.

26.8 Survey
-----------

Stores survey configuration.

26.9 SurveyResponse
-------------------

Stores survey responses.

Anonymous surveys must have a privacy-preserving storage and access design.

26.10 Poll
----------

Stores poll configuration and options.

26.11 PollVote
--------------

Stores voting records or anonymous vote records using an appropriate privacy-preserving structure.

26.12 PulseSurveySchedule
-------------------------

Stores recurring pulse survey configuration if required.

26.13 Suggestion
----------------

Stores employee suggestions.

26.14 SuggestionHistory
-----------------------

Stores suggestion workflow history where separate persistence is appropriate, or uses an appropriately bounded embedded history.

26.15 Announcement
------------------

Stores company announcements.

26.16 AnnouncementAcknowledgement
---------------------------------

Stores employee acknowledgement records.

26.17 EngagementEvent
---------------------

Stores company event information.

26.18 EventRegistration
-----------------------

Stores event registration records.

26.19 EventAttendance
---------------------

Stores attendance where separately required.

26.20 EventFeedback
-------------------

Stores event feedback where separately required.

26.21 EngagementActionPlan
--------------------------

Stores engagement improvement actions.

26.22 EngagementSettings
------------------------

Use existing settings infrastructure if available. Avoid duplicating global configuration storage.

These are conceptual entities, not mandatory model names. Inspect the existing schema and determine the final minimal model structure.

Use proper Employee relationships and indexes.

Do not duplicate existing Employee, Department, FileAsset, AuditLog or Notification models.

27\. DATA INTEGRITY AND BUSINESS RULES
======================================

27.1 Recognition integrity
--------------------------

*   Prevent unauthorized self-recognition where policy prohibits it.
    
*   Prevent duplicate submission from repeated requests.
    
*   Validate recipient eligibility.
    
*   Preserve recognition history.
    
*   Audit moderation and revocation.
    

27.2 Badge integrity
--------------------

*   Prevent duplicate automatic awards where policy defines one award per achievement.
    
*   Preserve award history.
    
*   Audit revocation.
    
*   Do not award from untrusted frontend data.
    

27.3 Points integrity
---------------------

*   Points must be calculated server-side.
    
*   Prevent duplicate event awards.
    
*   Record reversals.
    
*   Prevent negative or invalid balances where prohibited.
    
*   Apply configured expiry rules consistently.
    

27.4 Survey integrity
---------------------

*   Enforce survey eligibility.
    
*   Enforce response deadlines.
    
*   Prevent duplicate responses where configured.
    
*   Preserve historical responses.
    
*   Protect anonymous data.
    

27.5 Poll integrity
-------------------

*   Enforce one-vote rules.
    
*   Prevent voting after closure.
    
*   Prevent duplicate requests.
    
*   Preserve vote integrity.
    
*   Enforce result visibility.
    

27.6 Event integrity
--------------------

*   Prevent duplicate registration.
    
*   Prevent overbooking.
    
*   Protect waitlist ordering.
    
*   Record actual attendance through authorized operations.
    

27.7 Announcement integrity
---------------------------

*   Preserve acknowledgement history.
    
*   Prevent unauthorized publication.
    
*   Preserve published content history where required.
    

28\. SECURITY AND PRIVACY
=========================

Security is mandatory.

28.1 Authentication
-------------------

Reuse existing authentication and session architecture.

Verify:

*   Valid session.
    
*   Active user.
    
*   Current token validity.
    
*   Existing session revocation.
    
*   Existing tokenVersion controls.
    

28.2 RBAC
---------

Every protected API must verify the current role.

Do not trust client-provided roles or employee IDs.

28.3 Employee ownership
-----------------------

Employees can access only their own private engagement records.

28.4 Manager hierarchy
----------------------

Managers can access only authorized reporting records.

Revalidate hierarchy on every relevant request.

28.5 Anonymous survey protection
--------------------------------

*   Separate participation tracking from anonymous response content where necessary.
    
*   Do not return identity-response mappings.
    
*   Enforce minimum aggregation thresholds.
    
*   Protect raw responses.
    
*   Prevent inference from small groups.
    
*   Audit privileged access.
    

28.6 Anonymous suggestions
--------------------------

Protect submitter identity when anonymity is enabled.

Do not expose identity through ordinary API responses, comments or metadata.

28.7 File security
------------------

Reuse existing FileAsset and private storage.

*   Validate file types.
    
*   Validate size.
    
*   Use private storage.
    
*   Generate authorized signed URLs.
    
*   Verify ownership and permissions.
    
*   Prevent unauthorized downloads.
    
*   Do not use ephemeral production filesystem storage.
    

28.8 Content moderation
-----------------------

Support moderation for:

*   Recognition messages.
    
*   Comments.
    
*   Suggestions.
    
*   Announcement reactions.
    
*   Other employee-generated content.
    

Do not silently modify employee content without an auditable moderation action.

28.9 Audit logging
------------------

Reuse existing AuditLog.

Audit:

*   Recognition submission and moderation.
    
*   Badge creation and awarding.
    
*   Point awards and reversals.
    
*   Reward configuration and redemption.
    
*   Survey creation and configuration changes.
    
*   Survey publication and closure.
    
*   Poll creation and closure.
    
*   Survey export.
    
*   Sensitive analytics access where required.
    
*   Suggestion assignment and status changes.
    
*   Announcement publication and modification.
    
*   Event creation and registration administration.
    
*   Engagement action plan updates.
    
*   Administrative settings changes.
    

29\. CONCURRENCY AND SCALABILITY
================================

Handle concurrent operations safely.

Important scenarios:

*   Multiple employees voting simultaneously.
    
*   Duplicate poll submissions.
    
*   Multiple event registrations for the last available seat.
    
*   Concurrent waitlist promotions.
    
*   Duplicate point-award events.
    
*   Simultaneous recognition moderation.
    
*   Concurrent survey submissions.
    
*   Simultaneous action plan updates.
    
*   Scheduled announcements executing more than once.
    
*   Recurring pulse survey creation.
    

Use appropriate unique constraints, atomic operations, optimistic concurrency or transaction patterns supported by the existing MongoDB deployment.

Do not assume MongoDB transactions are available without checking the actual Atlas configuration.

Do not use in-memory state as the source of truth.

Use indexed queries and server-side pagination.

Avoid unbounded embedded arrays for votes, survey responses, comments, recognition history or event registrations.

30\. SCHEDULED OPERATIONS
=========================

The module may require scheduled processing for:

*   Scheduled announcement publication.
    
*   Announcement expiry.
    
*   Survey reminders.
    
*   Poll closing.
    
*   Pulse survey generation.
    
*   Birthday reminders.
    
*   Work anniversary reminders.
    
*   Event reminders.
    
*   Event waitlist promotions.
    
*   Engagement action deadline reminders.
    
*   Point expiry where configured.
    
*   Reward expiry where configured.
    

Use the existing scheduled-job or automation infrastructure if available.

If no reliable scheduler exists, document the required implementation and production configuration.

Scheduled operations must be:

*   Idempotent.
    
*   Authenticated.
    
*   Audited where appropriate.
    
*   Safe to retry.
    
*   Protected against duplicate execution.
    

Do not rely on a user's browser being open to execute scheduled tasks.

31\. SEARCH, FILTERS AND PAGINATION
===================================

Provide functional search and filters for:

*   Recognition.
    
*   Badges.
    
*   Surveys.
    
*   Polls.
    
*   Suggestions.
    
*   Announcements.
    
*   Events.
    
*   Engagement action plans.
    
*   Reports.
    

Support:

*   Date range.
    
*   Department.
    
*   Employee.
    
*   Status.
    
*   Category.
    
*   Type.
    
*   Target audience.
    

Use server-side pagination for large datasets.

Use an allowlist for sorting.

Do not retrieve all employee or engagement records into the browser.

32\. FRONTEND DESIGN REQUIREMENTS
=================================

Follow the existing design system.

Requirements:

*   Consistent theme.
    
*   Responsive design.
    
*   Professional cards and tables.
    
*   Clear status indicators.
    
*   Search and filters.
    
*   Loading states.
    
*   Empty states.
    
*   Error states.
    
*   Success feedback.
    
*   Form validation.
    
*   Confirmation dialogs.
    
*   Accessible controls.
    
*   Mobile-friendly layouts.
    

Every visible button must perform its advertised action.

Do not create placeholder controls.

Do not use hardcoded production data.

All dashboard metrics must come from actual database records.

33\. NAVIGATION INTEGRATION
===========================

Employee sidebar:

*   Engagement.
    
*   Recognition.
    
*   Surveys.
    
*   Polls.
    
*   Suggestions.
    
*   Events.
    

Manager sidebar:

*   Team Engagement.
    
*   Team Recognition.
    
*   Assigned Suggestions.
    
*   Team Activities.
    

Admin sidebar:

*   Engagement Dashboard.
    
*   Recognition.
    
*   Badges and Rewards.
    
*   Surveys.
    
*   Polls.
    
*   eNPS.
    
*   Pulse Surveys.
    
*   Suggestions.
    
*   Announcements.
    
*   Celebrations.
    
*   Events.
    
*   Action Plans.
    
*   Reports.
    

Show only authorized links.

Protect all direct routes and API requests independently.

Do not break existing navigation.

34\. ERROR HANDLING
===================

Handle:

*   Unauthorized access.
    
*   Inactive employee.
    
*   Invalid recipient.
    
*   Recognition already submitted.
    
*   Badge already awarded.
    
*   Invalid points transaction.
    
*   Survey not found.
    
*   Survey not active.
    
*   Survey deadline expired.
    
*   Duplicate survey response.
    
*   Anonymous survey access violation.
    
*   Poll already closed.
    
*   Duplicate vote.
    
*   Invalid poll selection.
    
*   Suggestion not found.
    
*   Unauthorized suggestion assignment.
    
*   Announcement not published.
    
*   Announcement expired.
    
*   Event registration closed.
    
*   Event capacity reached.
    
*   Duplicate event registration.
    
*   Invalid waitlist promotion.
    
*   Unauthorized attendance update.
    
*   Invalid action plan update.
    
*   File storage failure.
    
*   Concurrent modification.
    
*   Database failure.
    

Return safe and consistent error responses.

Do not expose stack traces, database internals, confidential employee data or secrets.

35\. TESTING REQUIREMENTS
=========================

Create a comprehensive Stage 9 test suite.

35.1 Recognition tests
----------------------

*   Employee recognition.
    
*   Manager recognition.
    
*   HR recognition.
    
*   Invalid recipient.
    
*   Self-recognition policy.
    
*   Private recognition privacy.
    
*   Public feed visibility.
    
*   Duplicate submission.
    
*   Moderation.
    
*   Comment and reaction permissions.
    

35.2 Badge tests
----------------

*   Create badge.
    
*   Update badge.
    
*   Award badge.
    
*   Automatic badge awarding.
    
*   Duplicate badge prevention.
    
*   Badge revocation.
    
*   Badge history.
    

35.3 Points and rewards tests
-----------------------------

*   Point award.
    
*   Duplicate award prevention.
    
*   Point reversal.
    
*   Balance calculation.
    
*   Expiry rules.
    
*   Leaderboard access.
    
*   Reward eligibility.
    
*   Redemption limits.
    
*   Unauthorized point modification.
    

35.4 Survey tests
-----------------

*   Survey creation.
    
*   Survey publication.
    
*   Survey scheduling.
    
*   Survey eligibility.
    
*   All supported question types.
    
*   Response submission.
    
*   Duplicate response prevention.
    
*   Survey closure.
    
*   Anonymous response privacy.
    
*   Aggregated reporting.
    
*   Minimum response thresholds.
    

35.5 Poll tests
---------------

*   Poll creation.
    
*   Poll publication.
    
*   Single-choice voting.
    
*   Multiple-choice voting.
    
*   One-vote enforcement.
    
*   Anonymous voting.
    
*   Duplicate voting prevention.
    
*   Deadline enforcement.
    
*   Concurrent voting.
    
*   Result privacy.
    

35.6 eNPS tests
---------------

*   Score 0.
    
*   Score 6.
    
*   Score 7.
    
*   Score 8.
    
*   Score 9.
    
*   Score 10.
    
*   Correct promoter classification.
    
*   Correct passive classification.
    
*   Correct detractor classification.
    
*   Correct eNPS formula.
    
*   Zero-response handling.
    
*   Privacy threshold.
    
*   Historical comparison.
    

35.7 Pulse survey tests
-----------------------

*   Recurring configuration.
    
*   Schedule execution.
    
*   Duplicate schedule prevention.
    
*   Period-based response handling.
    
*   Historical preservation.
    
*   Reminder processing.
    

35.8 Suggestions tests
----------------------

*   Suggestion submission.
    
*   Anonymous suggestion.
    
*   Identified suggestion.
    
*   Assignment.
    
*   Clarification.
    
*   Acceptance.
    
*   Rejection.
    
*   Implementation.
    
*   History.
    
*   Unauthorized access.
    

35.9 Announcement tests
-----------------------

*   Create.
    
*   Schedule.
    
*   Publish.
    
*   Expire.
    
*   Target audience.
    
*   Attachments.
    
*   Acknowledgement.
    
*   Duplicate acknowledgement.
    
*   Moderation.
    
*   Unauthorized access.
    

35.10 Birthday and anniversary tests
------------------------------------

*   Correct date detection.
    
*   Company timezone handling.
    
*   Visibility preferences.
    
*   Duplicate notification prevention.
    
*   Anniversary milestone calculation.
    

35.11 Event tests
-----------------

*   Event creation.
    
*   Registration.
    
*   Cancellation.
    
*   Capacity limit.
    
*   Concurrent registration.
    
*   Waitlist.
    
*   Waitlist promotion.
    
*   Attendance.
    
*   Event feedback.
    

35.12 Engagement action plan tests
----------------------------------

*   Create action.
    
*   Assign owner.
    
*   Update progress.
    
*   Change status.
    
*   Overdue detection.
    
*   Complete action.
    
*   Unauthorized update.
    

35.13 Role and privacy tests
----------------------------

Test all seven roles:

*   EMPLOYEE.
    
*   MANAGER.
    
*   HR\_ADMIN.
    
*   FINANCE\_ADMIN.
    
*   IT\_ADMIN.
    
*   SUPER\_ADMIN.
    
*   DEMO\_VIEWER.
    

Test direct API access, not just UI visibility.

35.14 Regression tests
----------------------

Run all existing project tests, including:

*   Authentication.
    
*   Session management.
    
*   RBAC.
    
*   Leave.
    
*   Attendance.
    
*   Payroll.
    
*   Travel and Expenses.
    
*   Performance Management.
    
*   Learning Management.
    
*   Notifications.
    
*   File storage.
    
*   Audit logging.
    
*   Shared dashboards.
    

Do not weaken or remove existing tests to make Stage 9 pass.

35.15 Test classification
-------------------------

Clearly distinguish:

*   Unit tests.
    
*   Mocked Prisma tests.
    
*   API integration tests.
    
*   Live MongoDB tests.
    
*   UI tests.
    
*   End-to-end tests.
    

Do not claim live database verification when only mocked tests were executed.

36\. ACCEPTANCE CRITERIA
========================

Stage 9 is acceptable only when:

1.  Recognition works.
    
2.  Recognition feed works.
    
3.  Recognition moderation works.
    
4.  Badge configuration works.
    
5.  Badge awarding works.
    
6.  Points and rewards work where enabled.
    
7.  Leaderboards respect privacy rules.
    
8.  Surveys work.
    
9.  Anonymous survey privacy is enforced.
    
10.  Polls work.
    
11.  Duplicate voting is prevented.
    
12.  eNPS calculation is accurate.
    
13.  Pulse surveys work.
    
14.  Suggestions work.
    
15.  Suggestion workflows work.
    
16.  Announcements work.
    
17.  Acknowledgement tracking works.
    
18.  Birthday and anniversary celebrations work.
    
19.  Event registration works.
    
20.  Event capacity and waitlists work.
    
21.  Event attendance and feedback work.
    
22.  Engagement action plans work.
    
23.  HR analytics work.
    
24.  CSV exports work safely.
    
25.  Notifications work.
    
26.  Scheduled operations are reliable.
    
27.  All roles are correctly restricted.
    
28.  Demo Viewer remains isolated.
    
29.  Audit logging works.
    
30.  Private file storage is enforced.
    
31.  Existing modules are not broken.
    
32.  All tests pass.
    
33.  Prisma validation succeeds.
    
34.  Prisma generation succeeds.
    
35.  Production build succeeds.
    
36.  No unauthorized database operation has been performed.
    

37\. IMPLEMENTATION EXECUTION INSTRUCTIONS
==========================================

Before implementation:

1.  Read the complete existing Prisma schema.
    
2.  Inspect authentication and session validation.
    
3.  Inspect RBAC and existing role restrictions.
    
4.  Inspect Employee and Department models.
    
5.  Inspect AuditLog.
    
6.  Inspect notification and email infrastructure.
    
7.  Inspect FileAsset and private storage.
    
8.  Inspect existing dashboard and design system.
    
9.  Inspect Stage 4 Attendance integration requirements.
    
10.  Inspect Stage 7 Performance Management integration requirements.
    
11.  Inspect Stage 8 Learning Management integration requirements.
    
12.  Inspect existing scheduled-job infrastructure.
    
13.  Identify reusable components.
    
14.  Prepare a requirement-to-implementation mapping.
    

Then implement the entire Stage 9 module.

Do not stop after creating database models.

Do not stop after creating APIs.

Do not stop after creating frontend pages.

Complete all employee, manager and HR Admin workflows.

Do not create static placeholder pages.

Do not create fake buttons.

Do not use hardcoded production dashboard numbers.

Do not weaken authentication or authorization.

Do not expose confidential employee responses.

Do not modify unrelated modules unless required for legitimate integration.

Do not run database push, migration, reset, seed or production writes without explicit approval.

38\. FINAL IMPLEMENTATION REPORT
================================

After implementation, provide a detailed report containing:

1.  Files created.
    
2.  Files modified.
    
3.  New Prisma models.
    
4.  Existing models reused.
    
5.  Schema changes.
    
6.  Recognition implementation.
    
7.  Badge implementation.
    
8.  Points and rewards implementation.
    
9.  Survey implementation.
    
10.  Poll implementation.
    
11.  eNPS implementation.
    
12.  Pulse survey implementation.
    
13.  Suggestion implementation.
    
14.  Announcement implementation.
    
15.  Birthday and anniversary implementation.
    
16.  Event implementation.
    
17.  Engagement action plan implementation.
    
18.  Employee UI implementation.
    
19.  Manager UI implementation.
    
20.  HR Admin UI implementation.
    
21.  API routes.
    
22.  Backend services.
    
23.  Role and permission enforcement.
    
24.  Anonymous data privacy protections.
    
25.  Notification implementation.
    
26.  Scheduled operations.
    
27.  Audit logging.
    
28.  Reports and exports.
    
29.  Stage 4 integration.
    
30.  Stage 7 integration.
    
31.  Stage 8 integration.
    
32.  Tests created and results.
    
33.  Existing regression test results.
    
34.  Prisma validation result.
    
35.  Prisma generation result.
    
36.  Production build result.
    
37.  Known limitations.
    
38.  Outstanding production prerequisites.
    

For every verification step, provide the actual command and exit code.

Clearly identify every feature as:

*   COMPLETE.
    
*   PARTIAL.
    
*   NOT IMPLEMENTED.
    
*   BLOCKED.
    
*   NOT VERIFIED.
    

Do not mark a feature complete merely because a page exists.

Do not claim live MongoDB verification if only mocked tests were executed.

Do not claim production readiness if required database synchronization, storage configuration, scheduler setup or operational prerequisites remain incomplete.

FINAL OBJECTIVE
===============

Deliver a complete, secure, maintainable and fully integrated Employee Engagement Management System.

The finished module must allow employees to appreciate colleagues, earn achievements, participate in surveys and polls, provide feedback, engage with company communication, celebrate milestones and participate in events.

HR must be able to understand employee engagement, measure eNPS, identify workplace issues, analyze trends and create improvement action plans.

All features must operate through the existing Employee Portal architecture, respect existing roles and permissions, preserve employee privacy, and work without breaking Stages 1–8.

**Stage 9 must be a fully functional employee engagement platform, not merely a recognition page or survey dashboard.**