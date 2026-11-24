-- Lead follow-up tasks carry customer details; keep them as private as leads (D06).
UPDATE projects SET visibility = 'private' WHERE name = 'Lead follow-ups' AND visibility = 'org';
