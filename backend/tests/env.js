// Point the app at the test database before any app code loads.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET = 'secret-used-only-in-tests';
