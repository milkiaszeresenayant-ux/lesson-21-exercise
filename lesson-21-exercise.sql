-- ============================================
-- LESSON 21 — CLASSWORK EXERCISE (SQL half)   ·   Task 21.5
-- Week 11 · Relational databases with SQLite
--
-- RUN IT (pick one):
--   sqlite3 communityhub.db            then:  .read lesson-21-exercise.sql
--   npm install better-sqlite3         and run the statements from Node
--   Node 22+ has SQLite built in — no install at all:
--     node -e "const{DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('ch.db');db.exec(require('fs').readFileSync('lesson-21-exercise.sql','utf8').split('\n').filter(l=>!l.trim().startsWith('.')).join('\n'))"
--   or paste statement-by-statement into https://sqlbolt.com/ (skip PART 0)
--
-- NOTE: lines starting with a dot (.headers, .mode, .read) are sqlite3 CLI
-- commands, not SQL. Strip them anywhere else — that's what the filter above does.
--
-- WHY THIS EXISTS: CommunityHub uses MongoDB, but most job adverts still say
-- SQL. And there is one thing here you cannot see in Mongo — watch PART 2,
-- where THE DATABASE ITSELF refuses a bad row. No Mongoose required.
--
-- Answer key: lesson-21-solution.sql  (try first, peek last).
-- ============================================


-- ============================================
-- PART 0 — GIVEN. Housekeeping so you can re-run this file safely.
-- ============================================
DROP TABLE IF EXISTS posts;
DROP TABLE IF EXISTS users;

.headers on
.mode column


-- ============================================
-- PART 1 — TODO: create the table and put rows in it.
-- ============================================

-- TODO 1.1 — create a `posts` table with:
--   id      INTEGER PRIMARY KEY          (SQLite fills this in for you)
--   author  TEXT     NOT NULL
--   title   TEXT     NOT NULL
--   likes   INTEGER  DEFAULT 0
--
-- Look at NOT NULL and DEFAULT while you type them. Those are the same two jobs
-- you hand-wrote in the JavaScript exercise — except here they are enforced by
-- the database engine, not by whoever remembered to call the right function.
--
-- CREATE TABLE posts (
--   ...
-- );
CREATE TABLE posts (
  id INTEGER PRIMARY KEY,
  author TEXT NOT NULL,
  title TEXT NOT NULL,
  likes INTEGER DEFAULT 0
);

-- TODO 1.2 — insert at least 3 rows. Give one author two posts (you need that
-- for the WHERE query below).

-- INSERT INTO posts (author, title, likes) VALUES
--   ('maisori', 'Hello SQL', 3),
--   ...;

INSERT INTO posts (author, title, likes) VALUES
  ('amina', 'Hello SQL', 3),
  ('amina', 'A second post', 0),
  ('brian', 'Learning SQLite', 5);
-- TODO 1.3 — see everything you inserted.
-- SELECT * FROM posts;
SELECT * FROM posts;

-- ============================================
-- PART 2 — TODO: try to break it. THIS IS THE POINT OF THE SQL HALF.
-- ============================================

-- TODO 2.1 — insert a post with NO title and run it. Write down the error.
-- INSERT INTO posts (author, likes) VALUES ('mallory', 5);
--
-- In the JavaScript exercise, the raw MongoDB store accepted exactly this and
-- replied "created". Here the database refuses it and nothing you write in Node
-- can talk it into changing its mind.
--
-- Your answer — what error did you get? NOT NULL constraint failed: posts.title


-- TODO 2.2 — insert a post with no `likes` value and then SELECT it.
--   What is `likes`? Which line of the CREATE TABLE decided that?
--   Answer: likes is 0 because the table sets DEFAULT 0.

INSERT INTO posts (author, title) VALUES ('dana', 'Default likes example');
SELECT * FROM posts WHERE title = 'Default likes example';

-- TODO 2.3 (write your answer as a comment):
--   Mongoose validation lives in your Node app. This NOT NULL lives in the
--   database. Someone connects with a different program — a Python script, a
--   colleague using a GUI — and inserts a bad row.
--     Which of the two stops them? The database's NOT NULL constraint.
--     Which of the two is CommunityHub relying on?  Mongoose validation in Node.js.


-- ============================================
-- PART 3 — TODO: query it.
-- ============================================

-- TODO 3.1 — all posts, most-liked first.
--   (SELECT ... ORDER BY ... DESC)
SELECT * FROM posts ORDER BY likes DESC;

-- TODO 3.2 — only the posts by one author.
--   (SELECT ... WHERE ...)
SELECT * FROM posts WHERE author = 'amina';

-- TODO 3.3 — how many posts does each author have?
--   (SELECT author, COUNT(*) ... GROUP BY ...)
SELECT author, COUNT(*) AS post_count
FROM posts
GROUP BY author;

-- ============================================
-- PART 4 — TODO: a second table and a JOIN.
-- ============================================

-- TODO 4.1 — create a `users` table: id INTEGER PRIMARY KEY, username TEXT NOT NULL
--            UNIQUE, email TEXT NOT NULL. Insert 2 users.
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL
);

INSERT INTO users (username, email) VALUES
  ('amina', 'amina@example.com'),
  ('brian', 'brian@example.com');
-- TODO 4.2 — add a `user_id` column to `posts` pointing at `users.id`.
--   SQLite:  ALTER TABLE posts ADD COLUMN user_id INTEGER REFERENCES users(id);
--   then UPDATE your existing rows to set it.
ALTER TABLE posts ADD COLUMN user_id INTEGER REFERENCES users(id);

INSERT OR IGNORE INTO users (username, email)
VALUES ('dana', 'dana@example.com');

UPDATE posts
SET user_id = (
  SELECT id FROM users WHERE users.username = posts.author
);

-- TODO 4.3 — write the JOIN: every post title next to its author's email.
--   SELECT posts.title, users.email
--   FROM posts
--   JOIN users ON ...;
SELECT posts.title, users.email
FROM posts
JOIN users ON users.id = posts.user_id;
--
-- Compare this to Mongoose:
--   await Post.find().populate('author', 'email')
-- The JOIN happens INSIDE the database and comes back as one result set.
-- `populate` is your ODM running a SECOND query and stitching the results
-- together in Node. Same outcome on screen, completely different work.


-- ============================================
-- PART 5 — TODO: the ORM question, in SQL.
--
-- An ORM (Prisma, Sequelize, TypeORM) is to SQL what Mongoose is to MongoDB.
-- Here is the query you just wrote, as Prisma would express it:
--
--   await prisma.post.findMany({ include: { user: true }, orderBy: { likes: 'desc' } })
--
-- And here is why people reach for one, beyond the typing. Suppose you build
-- the WHERE clause from a search box by gluing strings together:
--
--   db.exec("SELECT * FROM posts WHERE author = '" + req.query.author + "'");
--
-- Now somebody searches for:   '; DROP TABLE posts; --
-- Read the statement that produces. That is SQL injection, and it is still in
-- the OWASP Top 10 decades later.
--
-- The fix is PARAMETERS — the values never become part of the statement:
--   db.prepare("SELECT * FROM posts WHERE author = ?").all(req.query.author);
-- An ORM does this for you by default, everywhere, without you deciding to.
--
-- TODO 5.1 (answer as a comment):
--   Name the FOUR jobs an ORM/ODM does. (Same four as the JS exercise.)
--     1. SCHEMA  2. VALIDATION  3. CASTING + DEFAULTS  4. MAPPING
--
-- TODO 5.2 — REQUIRED IN YOUR README (this is graded, Task 21.5):
--   In 2–3 sentences of your own words: when would you choose SQL over NoSQL?
--   Use something you saw in this file, not something you read on a blog.
-- ============================================
