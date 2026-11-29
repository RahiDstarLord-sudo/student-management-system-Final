// Turns database errors caused by user input (a value too long for its column, out of
// range, or of the wrong type) into a 400 response instead of a 500.
//
// Every query made through backend/src/config/db.js is wrapped: if MariaDB rejects a value,
// the error is remembered for the request that made the query. If the controller then
// answers with a 5xx status, the answer becomes 400 with a short message that names the
// column. Any other database error is left alone and still gives a 500.
const { AsyncLocalStorage } = require("async_hooks");

const storage = new AsyncLocalStorage();
const WRAPPED = Symbol("dbInputErrorsWrapped");
const INPUT_ERRORS = {
  ER_DATA_TOO_LONG: "is too long",
  ER_WARN_DATA_OUT_OF_RANGE: "is out of range",
  ER_TRUNCATED_WRONG_VALUE_FOR_FIELD: "is not valid",
  ER_TRUNCATED_WRONG_VALUE: "is not valid",
};

function describe(error) {
  const reason = error && INPUT_ERRORS[error.code];
  if (!reason) return null;
  const column = /column '([^']+)'/i.exec(error.sqlMessage || error.message || "");
  return column ? `The value for ${column[1].replace(/_/g, " ")} ${reason}.` : `A submitted value ${reason}.`;
}

function record(store, error) {
  const message = describe(error);
  if (store && message && !store.inputError) store.inputError = message;
}

// Callback style: remember input errors and keep the request context inside the callback,
// so queries nested in callbacks are still tied to the request.
function wrapCallbackMethod(target, name) {
  const original = target[name];
  if (typeof original !== "function" || original[WRAPPED]) return;
  const wrapped = function (...args) {
    const store = storage.getStore();
    const last = args.length - 1;
    if (store && typeof args[last] === "function") {
      const callback = args[last];
      args[last] = function (error, ...rest) {
        if (error) record(store, error);
        return storage.run(store, () => callback.call(this, error, ...rest));
      };
    }
    return original.apply(this, args);
  };
  wrapped[WRAPPED] = true;
  target[name] = wrapped;
}

// Promise style: remember input errors from rejected queries.
function wrapPromiseMethod(target, name) {
  const original = target[name];
  if (typeof original !== "function" || original[WRAPPED]) return;
  const wrapped = function (...args) {
    const store = storage.getStore();
    return original.apply(this, args).catch((error) => {
      record(store, error);
      throw error;
    });
  };
  wrapped[WRAPPED] = true;
  target[name] = wrapped;
}

function wrapCallbackConnection(connection) {
  if (!connection || connection[WRAPPED]) return connection;
  wrapCallbackMethod(connection, "query");
  wrapCallbackMethod(connection, "execute");
  connection[WRAPPED] = true;
  return connection;
}

function wrapPromiseConnection(connection) {
  if (!connection || connection[WRAPPED]) return connection;
  wrapPromiseMethod(connection, "query");
  wrapPromiseMethod(connection, "execute");
  connection[WRAPPED] = true;
  return connection;
}

function wrapPool(pool) {
  if (!pool || pool[WRAPPED]) return pool;
  wrapCallbackMethod(pool, "query");
  wrapCallbackMethod(pool, "execute");

  if (typeof pool.getConnection === "function") {
    const getConnection = pool.getConnection;
    pool.getConnection = function (callback) {
      if (typeof callback !== "function") return getConnection.apply(this, arguments);
      const store = storage.getStore();
      return getConnection.call(this, (error, connection) => {
        if (!error) wrapCallbackConnection(connection);
        const run = () => callback(error, connection);
        return store ? storage.run(store, run) : run();
      });
    };
  }

  if (typeof pool.promise === "function") {
    const promise = pool.promise;
    pool.promise = function (...args) {
      const promisePool = promise.apply(this, args);
      if (promisePool && !promisePool[WRAPPED]) {
        wrapPromiseMethod(promisePool, "query");
        wrapPromiseMethod(promisePool, "execute");
        if (typeof promisePool.getConnection === "function") {
          const getPromiseConnection = promisePool.getConnection;
          promisePool.getConnection = function (...a) {
            return getPromiseConnection.apply(this, a).then(wrapPromiseConnection);
          };
        }
        promisePool[WRAPPED] = true;
      }
      return promisePool;
    };
  }

  pool[WRAPPED] = true;
  return pool;
}

// Express middleware: gives each request its own store and converts the final 5xx answer.
function requestContext(req, res, next) {
  const store = {};
  const status = res.status.bind(res);
  const json = res.json.bind(res);
  res.status = (code) => (code >= 500 && store.inputError ? status(400) : status(code));
  res.json = (body) => (res.statusCode === 400 && store.inputError ? json({ error: store.inputError }) : json(body));
  storage.run(store, next);
}

module.exports = { requestContext, wrapPool, describe };