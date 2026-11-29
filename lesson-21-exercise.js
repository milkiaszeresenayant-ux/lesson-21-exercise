// ============================================
// LESSON 21 — CLASSWORK EXERCISE
// Raw driver  ->  build your own mini-ODM  ->  real Mongoose
// Week 11 · Run with:  node lesson-21-exercise.js
//
// THE QUESTION THIS EXERCISE ANSWERS:
//   "Mongoose is just extra typing. Why not talk to the database directly?"
//
// You are GIVEN a raw, driver-style store (Part A) that accepts absolutely
// anything. You will BUILD the missing safety net yourself (Part B) — that
// net IS what an ODM/ORM is — and then throw yours away for the real one (Part C).
//
// SETUP
//   npm install mongoose        (Part C only)
//   Parts A and B need NO database and NO install. Just run the file.
//   Part C validates offline too. Set MONGODB_URI to also run the real save.
//
// TERMS (you will be asked this in an interview)
//   ORM = Object-RELATIONAL Mapper  → sits over SQL tables (Prisma, Sequelize)
//   ODM = Object-DOCUMENT   Mapper  → sits over documents  (Mongoose)
//   Same role: it stands between your JS objects and the database and
//   translates in both directions — and enforces the rules while it does.
//
// Answer key: lesson-21-solution.js  (try first, peek last).
// ============================================


// ============================================
// PART A — GIVEN. Read it, run it, then answer the question at the bottom.
// ============================================

// A 15-line stand-in for `db.collection('posts')`. It is deliberately dumb,
// and so is the real driver: IT STORES WHAT YOU HAND IT. No schema, no checks.
// (Real Mongo differs in one way noted at A4 — the id type. Same bug, worse.)
const rawPosts = {
  docs: [],
  insertOne(doc) {
    const _id = this.docs.length + 1;
    this.docs.push({ _id, ...doc });
    return { acknowledged: true, insertedId: _id };
  },
  find(query = {}) {
    const keys = Object.keys(query);
    return this.docs.filter((d) => keys.every((k) => d[k] === query[k]));
  },
  findOne(query = {}) {
    return this.find(query)[0] || null;
  },
};

// Four requests arriving at POST /api/posts. Only ONE of these is a valid post.
const requestsFromTheInternet = [
  { title: "Hello CommunityHub", content: "My first real post.", author: "amina", likes: 0 },
  { titel: "Typo in the field name", content: "Notice the missing 'l'.", author: "brian" },
  { title: "", content: "Empty title, and likes is a string.", author: "cyrus", likes: "3" },
  { title: "No content and no author at all" },
];

console.log("\n===== PART A — the raw driver =====");
for (const body of requestsFromTheInternet) {
  const result = rawPosts.insertOne(body); // <- the entire "validation" layer
  console.log(`  stored _id=${result.insertedId}  ->`, JSON.stringify(body));
}
console.log(`  documents now in the collection: ${rawPosts.docs.length}  (how many are valid? 1)`);

// A1 — the typo'd field. `titel` became a real field. `title` is undefined.
const typoPost = rawPosts.findOne({ author: "brian" });
console.log("\n  A1 typo'd field   ->  title:", typoPost.title, "| titel:", typoPost.titel);

// A2 — likes arrived as a STRING. Watch what "liking" this post does.
const stringLikes = rawPosts.findOne({ author: "cyrus" });
console.log("  A2 likes + 1      ->", stringLikes.likes + 1, `(expected 4, got "${stringLikes.likes + 1}")`);

// A3 — no defaults, no timestamps. Nobody wrote them, so nobody has them.
console.log("  A3 createdAt      ->", rawPosts.docs[0].createdAt, "| published ->", rawPosts.docs[0].published);

// A4 — ids. The URL gives you a STRING; the database stored something else.
console.log("  A4 findOne('1')   ->", rawPosts.findOne({ _id: "1" }), "  <- your GET /api/posts/1 route, 404ing forever");
console.log("     findOne( 1 )   ->", rawPosts.findOne({ _id: 1 }) ? "found" : "null");
// (Here it's string-vs-number. In real Mongo it's string-vs-ObjectId — identical bug,
//  and you must call `new ObjectId(id)` by hand at every call site. Mongoose casts it for you.)

// TODO A5 (discuss, write your answer as a comment here):
//   List every check that would have to be written BY HAND, in EVERY route that
//   writes a post, to stop all four of these problems. Count them.
//   Your answer:
//     1. Validate/whitelist field names and required fields.
//     2. Validate strings and their length limits.
//     3. Cast types and add defaults for missing values.
//     4. Generate timestamps and map/cast the record id at every route.
//   Now the real question: what happens when a teammate adds a fifth write route
//   next month and forgets your list? The inconsistent route can store bad data;
//   validation is not guaranteed unless every route is audited and maintained.


// ============================================
// PART B — TODO: build the mini-ODM.
//
// You are about to write, by hand, the four jobs every ORM/ODM does:
//   1. SCHEMA     — declare what fields exist
//   2. VALIDATION — reject what breaks the rules
//   3. CASTING + DEFAULTS — "3" -> 3, and fill in what's missing
//   4. MAPPING    — timestamps, and dropping fields nobody declared
//
// Write it ONCE here; every route then gets it for free. That sentence is the
// entire argument for ORMs, and you're about to prove it to yourself.
// ============================================

// The schema: a plain object describing the rules. This is `new mongoose.Schema({...})`
// with the magic removed — it's just data.
const postSchemaDef = {
  title:     { type: "string",  required: true, minlength: 3, maxlength: 200, trim: true },
  content:   { type: "string",  required: true, minlength: 10 },
  author:    { type: "string",  required: true },
  likes:     { type: "number",  default: 0 },
  published: { type: "boolean", default: true },
};

// TODO B1 — castValue(value, type)
//   Turn what arrived into the type the schema asked for.
//   "3" -> 3 for "number"; String(value) for "string"; Boolean(value) for "boolean".
//   Return undefined if the value can't be cast (e.g. Number("abc") is NaN).
function castValue(value, type) {
  if (value === undefined || value === null) return undefined;

  if (type === "number") {
    if (typeof value === "string" && value.trim() === "") return undefined;
    const casted = Number(value);
    return Number.isNaN(casted) ? undefined : casted;
  }

  if (type === "string") {
    if (typeof value === "string") return value;
    return String(value);
  }

  if (type === "boolean") return Boolean(value);
  return undefined;
}

// TODO B2 — applyDefaults(doc, schema)
//   For every schema field that has a `default` and is missing/undefined in doc,
//   fill it in. Return a NEW object (don't mutate the caller's request body).
function applyDefaults(doc, schema) {
  const result = { ...doc };
  for (const [field, rules] of Object.entries(schema)) {
    if (Object.prototype.hasOwnProperty.call(rules, "default")
      && (result[field] === undefined || result[field] === null)) {
      result[field] = typeof rules.default === "function"
        ? rules.default()
        : rules.default;
    }
  }
  return result;
}

// TODO B3 — validate(doc, schema)
//   Return an ARRAY of human-readable error messages (empty array = valid).
//   Check, for each field in the schema:
//     - required  -> "title is required"
//     - minlength -> "title must be at least 3 characters"
//     - maxlength -> "title must be at most 200 characters"
//     - type      -> "likes must be a number"
//   Write the messages the way a user should read them — these become your API's
//   400 response. (Mongoose's equivalent: required: [true, 'Title is required'])
function validate(doc, schema) {
  const errors = [];

  for (const [field, rules] of Object.entries(schema)) {
    const value = doc[field];
    const isMissing = value === undefined || value === null
      || (typeof value === "string" && value.length === 0);

    if (rules.required && isMissing) {
      errors.push(`${field} is required`);
      continue;
    }

    if (value === undefined || value === null) continue;

    if (typeof value !== rules.type
      && !(rules.type === "number" && typeof value === "number")
      && !(rules.type === "string" && typeof value === "string")
      && !(rules.type === "boolean" && typeof value === "boolean")) {
      errors.push(`${field} must be a ${rules.type}`);
      continue;
    }

    if (rules.type === "string") {
      if (rules.minlength !== undefined && value.length < rules.minlength) {
        errors.push(`${field} must be at least ${rules.minlength} characters`);
      }
      if (rules.maxlength !== undefined && value.length > rules.maxlength) {
        errors.push(`${field} must be at most ${rules.maxlength} characters`);
      }
    }
  }

  return errors;
}

// TODO B4 — defineModel(schema, collection)
//   Return an object with a `create(body)` method that, in this order:
//     1. keeps ONLY keys declared in the schema  (this is what kills the `titel` bug —
//        note Mongoose does exactly this, silently, and it surprises people)
//     2. trims strings where the schema says trim: true
//     3. casts every value to its declared type
//     4. applies defaults
//     5. validates -> if there are errors, return { ok: false, errors }
//     6. adds createdAt and updatedAt  (this is `{ timestamps: true }`)
//     7. inserts into the collection -> return { ok: true, doc }
//   Congratulations: this function is an ODM.
function defineModel(schema, collection) {
  return {
    create(body) {
      const supplied = body && typeof body === "object" ? body : {};
      let mapped = {};
      const castErrors = [];

      for (const field of Object.keys(schema)) {
        if (Object.prototype.hasOwnProperty.call(supplied, field)) {
          let value = supplied[field];
          if (schema[field].trim && typeof value === "string") {
            value = value.trim();
          }
          const casted = castValue(value, schema[field].type);
          mapped[field] = casted;
          if (casted === undefined && value !== undefined && value !== null
            && !(schema[field].type === "string" && typeof value === "string")) {
            castErrors.push(`${field} must be a ${schema[field].type}`);
          }
        }
      }

      mapped = applyDefaults(mapped, schema);
      const errors = validate(mapped, schema);
      const allErrors = [...new Set([...castErrors, ...errors])];
      if (allErrors.length > 0) return { ok: false, errors: allErrors };

      const now = new Date();
      mapped = { ...mapped, createdAt: now, updatedAt: now };
      const result = collection.insertOne(mapped);
      return { ok: true, doc: collection.findOne({ _id: result.insertedId }) };
    },
  };
}

// TODO B5 — run the SAME four requests through your model.
//   Expected: 1 accepted, 3 rejected with real messages, and the accepted one
//   comes back with likes: 0 (number), published: true, and timestamps.
//
const cleanPosts = {
  docs: [],
  insertOne(doc) {
    const _id = this.docs.length + 1;
    this.docs.push({ _id, ...doc });
    return { acknowledged: true, insertedId: _id };
  },
  find(query = {}) {
    const keys = Object.keys(query);
    return this.docs.filter((d) => keys.every((k) => d[k] === query[k]));
  },
  findOne(query = {}) {
    return this.find(query)[0] || null;
  },
};
const Post = defineModel(postSchemaDef, cleanPosts);
console.log("\n===== PART B — your mini-ODM =====");
for (const body of requestsFromTheInternet) {
  const result = Post.create(body);
  console.log(result.ok ? "  ACCEPTED " : "  REJECTED ", result.ok ? result.doc : result.errors);
}

// TODO B6 (write your answer as a comment):
//   How many lines is your mini-ODM? roughly 75 lines including the create method
//   Which of the four jobs was the most annoying to write? validation (especially
//   keeping required, lengths, types, and casting consistent)
//   Your model protects the routes that call Post.create(). What protects a route
//   that calls cleanPosts.insertOne() directly? nothing; direct collection access
//   bypasses the model and its safety net


// ============================================
// PART C — TODO: delete all of that and use the real thing.
//
// Same rules. Fewer lines. Plus hooks, populate, indexes, and a query builder
// you didn't have to write.
// ============================================

let mongoose;
try {
  mongoose = require("mongoose");
} catch {
  console.log("\n===== PART C — skipped: run `npm install mongoose` =====");
}

if (mongoose) {
  // TODO C1 — express postSchemaDef as a real Mongoose schema.
  //   Map each hand-written rule to its declarative option:
  //     your `required: true`   -> required: [true, 'Title is required']
  //     your minlength check    -> minlength: [3, 'Title must be at least 3 characters']
  //     your castValue()        -> type: Number     (casting is automatic)
  //     your applyDefaults()    -> default: 0
  //     your trim               -> trim: true
  //     your createdAt/updatedAt-> { timestamps: true }   <- second argument to Schema
  //
  const postSchema = new mongoose.Schema({
    title: {
      type: String,
      required: [true, "title is required"],
      minlength: [3, "title must be at least 3 characters"],
      maxlength: [200, "title must be at most 200 characters"],
      trim: true,
    },
    content: {
      type: String,
      required: [true, "content is required"],
      minlength: [10, "content must be at least 10 characters"],
    },
    author: {
      type: String,
      required: [true, "author is required"],
    },
    likes: { type: Number, default: 0 },
    published: { type: Boolean, default: true },
  }, { timestamps: true });

  postSchema.pre("save", function (next) {
    if (typeof this.title === "string") this.title = this.title.trim();
    next();
  });
  // This hook runs automatically before every save, no matter which route calls it,
  // so titles are trimmed consistently and surrounding-space mistakes are prevented.

  const RealPost = mongoose.models.Post || mongoose.model("Post", postSchema);

  // TODO C2 — validate the SAME four requests, with NO database connection.
  //   Mongoose validates offline: `await doc.validate()` throws a ValidationError
  //   (and resolves silently when the document is fine). Log accepted/rejected the
  //   way Part B does and compare the two outputs — they should AGREE.
  //   Read the error messages off `Object.values(err.errors).map(e => e.message)`.
  //   You need `await`, so put the rest of Part C inside:  (async () => { ... })();
  //
  (async () => {
    console.log("\n===== PART C — real Mongoose (offline validation) =====");
    for (const body of requestsFromTheInternet) {
      const doc = new RealPost(body);
      try {
        await doc.validate();
        console.log("  ACCEPTED ", doc.toObject());
      } catch (err) {
        const errors = Object.values(err.errors).map((error) => error.message);
        console.log("  REJECTED ", errors);
      }
    }

  // TODO C3 — the `titel` bug, one more time.
  //   Build a doc from the typo'd request and log `doc.title` and `doc.titel`.
  //   Mongoose DROPS undeclared fields silently — same result as your step-1
  //   whitelist. Know this, because a POST returning 201 with a field missing
  //   from the database is the week-11 version of the CSS-class-that-doesn't-exist bug.
    const typoDoc = new RealPost(requestsFromTheInternet[1]);
    console.log("  C3 typo'd field   -> title:", typoDoc.title, "| titel:", typoDoc.titel);

  // TODO C4 — REAL database round trip. Only runs if MONGODB_URI is set.
  //   a) await mongoose.connect(process.env.MONGODB_URI)
  //   b) create one valid post
  //   c) find it by its id, passing the id as a STRING — note that it works.
  //      (Part A's A4 bug does not exist here: the ODM casts "652f…" to ObjectId.)
  //   d) try findByIdAndUpdate(id, { title: "x" }, { new: true })            -> saved?
  //      then    findByIdAndUpdate(id, { title: "x" }, { new: true, runValidators: true })
  //      Explain the difference out loud. One of these is the unguarded back door.
  //   e) await mongoose.disconnect()
  //
    if (process.env.MONGODB_URI) {
      await mongoose.connect(process.env.MONGODB_URI);
      try {
        const validPost = await RealPost.create(requestsFromTheInternet[0]);
        console.log("  C4 created       ->", validPost._id.toString());

        const foundPost = await RealPost.findById(validPost._id.toString());
        console.log("  C4 found by string id ->", Boolean(foundPost));

        const unvalidatedUpdate = await RealPost.findByIdAndUpdate(
          validPost._id,
          { title: "x" },
          { new: true }
        );
        console.log("  C4 update without validators ->", unvalidatedUpdate.title);

        try {
          await RealPost.findByIdAndUpdate(
            validPost._id,
            { title: "x" },
            { new: true, runValidators: true }
          );
          console.log("  C4 update with validators   -> unexpectedly accepted");
        } catch (validationError) {
          const messages = Object.values(validationError.errors).map((error) => error.message);
          console.log("  C4 update with validators   -> rejected:", messages);
        }
      } finally {
        await mongoose.disconnect();
      }
    }
  })().catch((err) => {
    console.error("  C4/Mongoose error:", err.message);
  });
}

// ============================================
// BONUS — the thing your mini-ODM could never do cleanly: HOOKS.
//
// TODO: add this to your schema and explain what it protects:
//
//   postSchema.pre("save", function (next) {
//     this.title = this.title.trim();
//     next();
//   });
//
// It runs on EVERY save, from EVERY route, forever — including routes written by
// someone who never read your code. That is the whole argument for an ORM in one
// feature, and next lesson it's what stops a plaintext password reaching your
// database.
//
// TODO (honest counter-argument, answer as a comment):
//   One thing an ORM/ODM makes WORSE: it adds abstraction and can hide SQL/Mongo
//   behavior, requiring extra debugging and sometimes hurting performance.
//   Mongoose rules live in the Node app, so they do not run when someone edits a
//   document directly in MongoDB Compass. MongoDB itself has no Mongoose validation
//   for that path unless collection-level validators are configured. A SQL database
//   would enforce constraints (NOT NULL, CHECK, UNIQUE, foreign keys) in the database
//   engine itself, independently of the application.
// ============================================
