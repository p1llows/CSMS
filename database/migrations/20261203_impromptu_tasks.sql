-- Support student-logged completed tasks awaiting faculty/admin verification
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS is_impromptu BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS submitted_by INTEGER REFERENCES users(id);

ALTER TABLE task_applications
  ADD COLUMN IF NOT EXISTS supervisor_name VARCHAR(150);
