-- Migration 021: Seed module permissions used by route guards.
-- Routes already require these keys; earlier migrations seeded only part of them.
-- Additive and idempotent: INSERT IGNORE on unique keys, so a database that
-- already holds these rows (the live database) is left unchanged.
-- Only the admin role receives them. No rows are updated or deleted.

INSERT IGNORE INTO permissions
    (permission_key, permission_name, description)
VALUES
    ('attendance.manage',   'Manage Attendance',    'View and record attendance and attendance reports'),
    ('courses.manage',      'Manage Courses',       'Create, update and delete courses; review course selection requests'),
    ('departments.manage',  'Manage Departments',   'Create and manage departments'),
    ('exam_marks.manage',   'Manage Exam Marks',    'Set up and enter examination marks'),
    ('examinations.manage', 'Manage Examinations',  'Create and manage examinations and exam courses'),
    ('fees.manage',         'Manage Fees',          'Create invoices and record fee payments'),
    ('leaves.manage',       'Manage Leave Requests','Review and decide leave requests'),
    ('messages.manage',     'Manage Messages',      'Send and manage administration messages'),
    ('results.manage',      'Manage Results',       'View and save results and exam results'),
    ('results.publish',     'Publish Results',      'Publish or unpublish examination results'),
    ('timetable.manage',    'Manage Timetable',     'Manage timetable versions and entries');

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
INNER JOIN permissions p
    ON p.permission_key IN (
        'attendance.manage',
        'courses.manage',
        'departments.manage',
        'exam_marks.manage',
        'examinations.manage',
        'fees.manage',
        'leaves.manage',
        'messages.manage',
        'results.manage',
        'results.publish',
        'timetable.manage'
    )
WHERE r.role_key = 'admin';