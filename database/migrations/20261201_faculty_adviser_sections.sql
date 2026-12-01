-- Add faculty adviser section assignments
CREATE TABLE IF NOT EXISTS faculty_adviser_sections (
    id SERIAL PRIMARY KEY,
    faculty_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    year_level INTEGER,
    section VARCHAR(20) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_faculty_adviser_sections_unique
    ON faculty_adviser_sections (faculty_id, COALESCE(year_level, 0), LOWER(section));

CREATE INDEX IF NOT EXISTS idx_faculty_adviser_sections_faculty_id
    ON faculty_adviser_sections (faculty_id);
