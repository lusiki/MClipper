import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'

export const budget = sqliteTable('budget', {
  bucket: text('bucket').primaryKey(),
  available: integer('available').notNull()
})
