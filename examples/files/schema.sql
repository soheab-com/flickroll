-- One row of facts per stored file.
CREATE TABLE IF NOT EXISTS media (
    filename    TEXT PRIMARY KEY,
    kind        TEXT NOT NULL CHECK (kind IN ('image', 'video', 'text')),
    size        BIGINT NOT NULL,
    rating      SMALLINT NOT NULL DEFAULT 0,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX media_newest ON media (uploaded_at DESC, filename);

/* The most viewed files of the last month */
SELECT m.filename, count(*) AS views, max(a.at) AS "last seen"
FROM media m
LEFT JOIN accesses a USING (filename)
WHERE a.at > now() - interval '1 month' AND m.rating >= $1
GROUP BY m.filename
HAVING count(*) > 10
ORDER BY views DESC NULLS LAST
LIMIT 25;
