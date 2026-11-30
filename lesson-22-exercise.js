// ============================================
// LESSON 22 — CLASSWORK EXERCISE
// Plaintext  ->  hash at the call site  ->  put the rule in the MODEL  ->  JWT
// Week 11 · Run with:  node lesson-22-exercise.js
//
// THE QUESTION THIS EXERCISE ANSWERS:
//   "I already hash the password in my register route. Why does it need to be in
//    the schema?"
//
// Because a rule in a route protects that route. A rule in the model protects
// every route that will ever exist — including the ones your teammate writes
// next month without reading your code. Yesterday that idea saved you from a
// typo'd field. Today it's the only thing standing between a leak and a
// plaintext password.
//
// SETUP
//   npm install
//   NO DATABASE NEEDED — everything here runs offline.
//   (Set MONGODB_URI to additionally prove the hook on a real .save().)
//
// STRUCTURE: put each part in its own async function and call them from ONE
//   async function main() { partA(); await partB(); await partC(); await partD(); }
//   main();
// Several separate async IIFEs will interleave their output and you'll see
// Part D print before Part B. Order matters when you're reading a lesson.
//
// Answer key: lesson-22-solution.js  (try first, peek last).
// ============================================

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

// Never hard-code this in a real app — it belongs in .env, loaded with dotenv.
// Anyone holding your JWT secret can mint a token for ANY user.
const JWT_SECRET = process.env.JWT_SECRET || "dev-only-not-a-real-secret";


// ============================================
// PART A — GIVEN. Read it, run it, then find the disaster.
// ============================================

// The same dumb store as Lesson 21. It keeps what you hand it.
const rawUsers = {
  docs: [],
  insertOne(doc) {
    const _id = this.docs.length + 1;
    this.docs.push({ _id, ...doc });
    return { insertedId: _id };
  },
  findOne(query) {
    const keys = Object.keys(query);
    return this.docs.find((d) => keys.every((k) => d[k] === query[k])) || null;
  },
};

// WRITE PATH 1 — the registration route.
function registerNaive({ username, email, password }) {
  const { insertedId } = rawUsers.insertOne({ username, email, password });
  // ...and this object is what the route sends back as JSON:
  return { _id: insertedId, username, email, password };
}

// WRITE PATH 2 — the seed script nobody thinks about at 11pm.
function seedAdminNaive() {
  rawUsers.insertOne({ username: "admin", email: "admin@communityhub.io", password: "admin123" });
}

function loginNaive(email, password) {
  const user = rawUsers.findOne({ email });
  if (!user) return { ok: false, error: "No account with that email" };
  if (user.password !== password) return { ok: false, error: "Wrong password" };
  return { ok: true, user };
}

async function partA() {
  console.log("\n===== PART A — hand-rolled auth =====");
  const apiResponse = registerNaive({ username: "amina", email: "amina@example.com", password: "chelsea2024" });
  seedAdminNaive();
  console.log("  what the API sent back  ->", JSON.stringify(apiResponse));
  console.log("  what is in the database ->", JSON.stringify(rawUsers.docs));
  console.log("  login(wrong email)      ->", loginNaive("nobody@example.com", "x").error);
  console.log("  login(wrong password)   ->", loginNaive("amina@example.com", "x").error);
}

// TODO A1 (discuss, answer as comments):
//   Name FOUR things wrong with Part A. Two are about storage, one is about the
//   response, and one is about those two different login error messages.
//     1.
//     2.
//     3.
//     4.
//   (Hint for the fourth: what can an attacker learn by trying 1,000 emails?)
//   1. The registration write path stores passwords in plaintext.
//   2. The seed write path also stores a plaintext password.
//   3. The registration response exposes the password to the browser.
//   4. Different login errors reveal whether an email is registered, enabling
//      account enumeration. Use one generic credential error instead.


// ============================================
// PART B — TODO: hash at the call site. This is the fix most people stop at.
// ============================================

// TODO B1 — registerHashed({ username, email, password })
//   Hash with bcrypt before storing:  await bcrypt.hash(password, 10)
//   Store the HASH. Return an object WITHOUT the password field.
//   (10 is the cost factor. bcrypt is slow on purpose — that slowness is the
//    feature. The salt is generated for you and lives inside the hash string.)
async function registerHashed({ username, email, password }) {
  const hashedPassword = await bcrypt.hash(password, 10);
  const { insertedId } = hashedUsers.insertOne({
    username,
    email,
    password: hashedPassword,
  });
  return { _id: insertedId, username, email };
}

// TODO B2 — loginHashed(email, password)
//   Look the user up, then `await bcrypt.compare(password, user.password)`.
//   Return the SAME generic error for "no such email" and "wrong password":
//     { ok: false, error: "Invalid credentials" }
async function loginHashed(email, password) {
  const user = hashedUsers.findOne({ email });
  if (!user) return { ok: false, error: "Invalid credentials" };

  const passwordMatches = await bcrypt.compare(password, user.password);
  if (!passwordMatches) return { ok: false, error: "Invalid credentials" };
  const safeUser = { ...user };
  delete safeUser.password;
  return { ok: true, user: safeUser };
}

// TODO B3 — now fix the OTHER write path.
//   Copy your hashing line into seedAdmin too. Then answer:
//     How many write paths will a real app have? (register, seed, admin-create,
//     password-reset, an import script, a test fixture...)  _____
//     What happens the first time one of them forgets?      _____
// Answer: a real app can have many write paths, not just one.
// If one forgets hashing, plaintext credentials enter the database.

// TODO B4 — run it and print the store. No readable password should survive.
const hashedUsers = {
  docs: [],
  insertOne(doc) {
    const _id = this.docs.length + 1;
    this.docs.push({ _id, ...doc });
    return { insertedId: _id };
  },
  findOne(query) {
    const keys = Object.keys(query);
    return this.docs.find((d) => keys.every((k) => d[k] === query[k])) || null;
  },
};

async function seedAdminHashed() {
  const password = await bcrypt.hash("admin123", 10);
  hashedUsers.insertOne({
    username: "admin",
    email: "admin@communityhub.io",
    password,
  });
}


// ============================================
// PART C — TODO: move the rule into the model.
//
// Stop asking every developer to remember. Make forgetting impossible.
// ============================================

let mongoose;
let saveModel;
let UserModel;
try {
  mongoose = require("mongoose");
} catch {
  console.log("\n===== PART C — skipped: run `npm install mongoose` =====");
}

if (mongoose) {
  // TODO C1 — write the User schema (Task 22.1):
  //   username: String, required, unique, trim, 3–30 chars
  //   email:    String, required, unique, lowercase, match /^\S+@\S+\.\S+$/
  //   password: String, required, minlength 6, AND `select: false`
  //             (so it is left out of query results unless you ask for it)
  //   A toJSON transform below also removes it from serialized responses,
  //   including newly created documents.
  //   role:     String, enum ['user','admin'], default 'user'
  //   + { timestamps: true }
  const userSchema = new mongoose.Schema(
    {
      username: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        minlength: 3,
        maxlength: 30,
      },
      email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        match: /^\S+@\S+\.\S+$/,
      },
      password: {
        type: String,
        required: true,
        minlength: 6,
        select: false,
      },
      role: {
        type: String,
        enum: ["user", "admin"],
        default: "user",
      },
    },
    { timestamps: true }
  );
  userSchema.set("toJSON", {
    transform(doc, result) {
      delete result.password;
      return result;
    },
  });

  // TODO C2 — the hook. This is the whole lesson.
  //   Write it as a NAMED function so you can also call it directly below:
  //
  //   async function hashPassword(next) {
  //     if (!this.isModified("password")) return next();   // <- don't re-hash a hash
  //     this.password = await bcrypt.hash(this.password, 10);
  //     next();
  //   }
  //   userSchema.pre("save", hashPassword);
  async function hashPassword(next) {
    if (!this.isModified("password")) return next();
    try {
      this.password = await bcrypt.hash(this.password, 10);
    } catch (error) {
      return next(error);
    }
    return next();
  }

  userSchema.pre("save", hashPassword);
  //
  //   A hook is just a function the ODM calls at a fixed moment, with `this` set
  //   to the document. Why the isModified guard? Without it, every save of an
  //   existing user re-hashes the hash — and login stops working forever.

  // TODO C3 — the instance method (Task 22.1):
  //   userSchema.methods.comparePassword = function (candidate) {
  //     return bcrypt.compare(candidate, this.password);
  //   };
  //   Methods live on the document, so every route gets them for free.
  //   Because password is select:false, login queries must opt in with
  //   .select("+password") before calling comparePassword().
  userSchema.methods.comparePassword = function (candidate) {
    return bcrypt.compare(candidate, this.password);
  };

  UserModel = mongoose.models.User || mongoose.model("User", userSchema);

  // TODO C4 — PROVE IT. Write the "forgetful teammate" write path — one that does
  //   NOT hash anything, just like the Part A seed script:
  //
  //   const careless = new User({ username: "brian", email: "b@example.com",
  //                               password: "plaintext123" });
  //
  //   Then run the save hooks and log `careless.password`.
  //   With MONGODB_URI set, use the real thing:  await careless.save();
  //   Offline, write a stand-in for what .save() does internally:
  //
  //     async function save(doc) {
  //       await new Promise((res, rej) => hashPassword.call(doc, (e) => e ? rej(e) : res()));
  //       doc.unmarkModified("password");   // .save() clears the modified flags too
  //       return doc;
  //     }
  //
  //   Expected: a $2b$… hash, produced by code that never asked for one.
  //   THAT is the difference between a promise and a guarantee.
  //
  //   Then prove the guard: change `careless.username`, save AGAIN, and check the
  //   hash is unchanged. (Drop the isModified line and watch login break forever —
  //   the second save hashes the hash, and nothing errors.)
  async function save(doc) {
    await new Promise((resolve, reject) => {
      hashPassword.call(doc, (error) => error ? reject(error) : resolve());
    });
    doc.unmarkModified("password");
    return doc;
  }
  saveModel = save;

  // TODO C5 — the hole in the net (important, don't skip):
  //   await User.findByIdAndUpdate(id, { password: "newpass" })
  //   ...does NOT run pre('save'). Write one comment explaining what that means
  //   for a "change my password" route, and what to do instead.
  // findByIdAndUpdate bypasses save hooks, so it could store "newpass"
  // unchanged. Use a document save or find the user, set password, and
  // await user.save() so the password hook runs. Alternatively use a
  // dedicated, explicitly hashed update pipeline.
}


// ============================================
// PART D — TODO: tokens, and the middleware that guards the gate.
// ============================================

// TODO D1 — generateToken(userId)
//   return jwt.sign({ id: userId }, JWT_SECRET, { expiresIn: "7d" })
//   Then log the token and paste it into https://jwt.io/.
//   You can read the payload WITHOUT the secret — a JWT is signed, not encrypted.
//   So: never put anything private in it.
function generateToken(userId) {
  return jwt.sign({ id: userId }, JWT_SECRET, { expiresIn: "7d" });
}

// TODO D2 — FORGE one, the way an attacker would: keep the header and signature,
//   swap the `id` in the payload for someone else's, and try to verify it.
//
//     const [header, payload, signature] = token.split(".");
//     const forgedPayload = { ...jwt.decode(token), id: "someone-elses-id" };
//     const forged = [header, Buffer.from(JSON.stringify(forgedPayload)).toString("base64url"), signature].join(".");
//
//   Call jwt.verify(forged, JWT_SECRET) in a try/catch and log err.name + err.message.
//   Expected: JsonWebTokenError: invalid signature. You could READ the payload
//   without the secret, but you cannot CHANGE it — that's exactly what signing buys.

// TODO D3 — protect(req, res, next), the middleware (Task 22.3):
//   - no `Authorization` header, or it doesn't start with "Bearer " -> 401
//   - jwt.verify throws (tampered or expired)                       -> 401
//   - otherwise: look the user up, attach it as req.user, call next()
//   Look the user up in the database — don't just trust the payload. The token
//   may belong to an account that was deleted yesterday.
async function protect(req, res, next) {
  const authorization = req.headers && req.headers.authorization;
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  let decoded;
  try {
    const token = authorization.slice("Bearer ".length);
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const userId = decoded && typeof decoded === "object" ? decoded.id : undefined;
  if ((typeof userId !== "string" && typeof userId !== "number") || userId === "") {
    return res.status(401).json({ error: "Unauthorized" });
  }

  let user;
  try {
    user = await findUserById(userId);
  } catch (error) {
    return next(error);
  }

  if (!user) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  req.user = user;
  return next();
}

// TODO D4 — test it with a FAKE req/res (no Express, no server needed):
//
//   const fakeRes = { statusCode: null, body: null,
//     status(c) { this.statusCode = c; return this; },
//     json(b)   { this.body = b; return this; } };
//
//   Three cases, all three must pass:
//     a) {} (no headers)                       -> 401
//     b) { authorization: "Bearer garbage" }   -> 401
//     c) { authorization: `Bearer ${realToken}` } -> next() called, req.user set


// ============================================
// BONUS — authorization (Task 22.4). Authentication is "who are you" (401).
// Authorization is "are you allowed" (403). They are not the same check, and
// `protect` only does the first one.
//
// TODO — write canEdit(post, user):
//   returns true if the user owns the post OR user.role === 'admin'.
//   ⚠️ `post.author` and `user._id` are ObjectIds, not strings.
//      post.author === user._id  is ALWAYS false — compare .toString() on both.
//
// TODO (answer as a comment): a route has `protect` on it, and any logged-in
//   user can still delete anyone's post. Which check is missing, and which
//   status code should the refusal use?
// ============================================
function canEdit(post, user) {
  return (
    post.author.toString() === user._id.toString() ||
    user.role === "admin"
  );
}

// The missing check is authorization (ownership or admin permission).
// Refuse unauthorized deletion with HTTP 403 Forbidden.

let findUserById = async (id) => {
  return hashedUsers.findOne({ _id: Number(id) }) || null;
};
let tokenUserId = 1;

async function partB() {
  console.log("\n===== PART B — hash at the call site =====");
  const registered = await registerHashed({
    username: "amina",
    email: "amina@example.com",
    password: "chelsea2024",
  });
  await seedAdminHashed();

  console.log("  registration response ->", JSON.stringify(registered));
  console.log("  hashed store          ->", JSON.stringify(hashedUsers.docs));
  const wrongPassword = await loginHashed("amina@example.com", "x");
  const unknownEmail = await loginHashed("nobody@example.com", "x");
  const correctPassword = await loginHashed("amina@example.com", "chelsea2024");
  if (wrongPassword.error !== unknownEmail.error) {
    throw new Error("Login errors reveal whether an email exists");
  }
  if (correctPassword.user.password !== undefined) {
    throw new Error("Login response exposed the password hash");
  }
  if (hashedUsers.docs.some((user) => ["chelsea2024", "admin123"].includes(user.password))) {
    throw new Error("Plaintext password found in hashed store");
  }

  console.log("  wrong password        ->", wrongPassword);
  console.log("  unknown email         ->", unknownEmail);
  console.log("  correct password      ->", correctPassword);
}

async function partC() {
  console.log("\n===== PART C — model-level protection =====");
  if (!mongoose) {
    console.log("  skipped: run npm install mongoose");
    return;
  }

  if (process.env.MONGODB_URI) {
    await mongoose.connect(process.env.MONGODB_URI);
    findUserById = async (id) => mongoose.models.User.findById(id);
  }

  const careless = new UserModel({
    username: "brian",
    email: "b@example.com",
    password: "plaintext123",
  });

  if (process.env.MONGODB_URI) {
    await careless.save();
    tokenUserId = careless._id.toString();
  } else {
    await saveModel(careless);
  }

  console.log("  careless.password after first save ->", careless.password);
  if (!careless.password.startsWith("$2")) {
    throw new Error("Save hook did not hash the password");
  }
  if (careless.toJSON().password !== undefined) {
    throw new Error("Serialized user exposed the password hash");
  }
  if (!(await careless.comparePassword("plaintext123"))) {
    throw new Error("Password comparison failed after hashing");
  }
  const passwordAfterFirstSave = careless.password;
  careless.username = "brian-updated";

  if (process.env.MONGODB_URI) {
    await careless.save();
  } else {
    await saveModel(careless);
  }

  console.log("  hash unchanged after second save  ->",
    passwordAfterFirstSave === careless.password);
  if (passwordAfterFirstSave !== careless.password) {
    throw new Error("Save hook re-hashed an unchanged password");
  }

  findUserById = async (id) => {
    if (process.env.MONGODB_URI) {
      return mongoose.models.User.findById(id);
    }
    return hashedUsers.findOne({ _id: Number(id) }) || null;
  };
}

async function partD() {
  console.log("\n===== PART D — JWT and middleware =====");
  const realToken = generateToken(tokenUserId);
  console.log("  token ->", realToken);

  const [header, payload, signature] = realToken.split(".");
  const forgedPayload = { ...jwt.decode(realToken), id: "someone-elses-id" };
  const forged = [
    header,
    Buffer.from(JSON.stringify(forgedPayload)).toString("base64url"),
    signature,
  ].join(".");

  try {
    jwt.verify(forged, JWT_SECRET);
  } catch (error) {
    console.log("  forged token ->", `${error.name}: ${error.message}`);
  }

  const fakeRes = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  let nextCalled = false;
  await protect({ headers: {} }, fakeRes, () => {});
  if (fakeRes.statusCode !== 401) throw new Error("Missing-header check failed");
  console.log("  no header ->", fakeRes.statusCode);

  fakeRes.statusCode = null;
  fakeRes.body = null;
  await protect(
    { headers: { authorization: "Bearer garbage" } },
    fakeRes,
    () => {}
  );
  if (fakeRes.statusCode !== 401) throw new Error("Invalid-token check failed");
  console.log("  garbage token ->", fakeRes.statusCode);

  fakeRes.statusCode = null;
  fakeRes.body = null;
  const validReq = { headers: { authorization: `Bearer ${realToken}` } };
  await protect(
    validReq,
    fakeRes,
    () => {
      nextCalled = true;
    }
  );
  if (!nextCalled || !validReq.user) throw new Error("Valid-token check failed");
  console.log("  valid token -> next called:", nextCalled, "| user set:", Boolean(validReq.user));

  const originalFindUserById = findUserById;
  let lookupError;
  try {
    findUserById = async () => {
      throw new Error("Database unavailable");
    };
    await protect(validReq, fakeRes, (error) => {
      lookupError = error;
    });
  } finally {
    findUserById = originalFindUserById;
  }
  if (!lookupError || lookupError.message !== "Database unavailable") {
    throw new Error("Database lookup error was not forwarded");
  }
  console.log("  database lookup error -> forwarded to error handler");
}

async function main() {
  await partA();
  await partB();
  await partC();
  await partD();
}

main().catch((error) => {
  console.error("Exercise failed:", error);
  process.exitCode = 1;
});
