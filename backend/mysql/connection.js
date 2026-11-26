import mysql from 'mysql2/promise';

export const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'geargrid',
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE || 'geargrid',
  charset: 'utf8mb4',
  timezone: 'Z',
  decimalNumbers: true,
  connectionLimit: 10,
  ...(process.env.MYSQL_TLS === '1' && { ssl: { rejectUnauthorized: true } }),
});

pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

export async function query(db, sql, args = []) {
  const [result] = await db.execute(sql, args);
  return result;
}

export async function transaction(work) {
  for (let attempt = 0; ; attempt++) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      if (attempt >= 2 || !['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(error.code)) throw error;
    } finally {
      connection.release();
    }
  }
}
