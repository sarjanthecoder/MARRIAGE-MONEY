// Imported FIRST by every test file so NODE_ENV=test is set before any app/config module evaluates.
// Guarantees tests use the in-memory store and can never persist into backend/.dev-firestore.json.
process.env.NODE_ENV = 'test';
process.env.USE_LOCAL_FIRESTORE_FALLBACK = 'true';
