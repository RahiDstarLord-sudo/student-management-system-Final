-- Academic Structure management permissions.
-- Only the primary admin role receives these permissions.
-- Existing academic records and other role permissions remain unchanged.

INSERT IGNORE INTO permissions
    (permission_key, permission_name, description)
VALUES
    (
        'academic_years.manage',
        'Manage Academic Years',
        'View, create, update and deactivate academic years while preserving historical records'
    ),
    (
        'semesters.manage',
        'Manage Semesters',
        'View, create, update and deactivate semesters while preserving historical records'
    );

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
INNER JOIN permissions p
    ON p.permission_key IN (
        'academic_years.manage',
        'semesters.manage'
    )
WHERE r.role_key = 'admin';
