-- Which AI provider / model wrote an assistant message (NULL for older messages).
ALTER TABLE chat_messages ADD COLUMN provider TEXT;
ALTER TABLE chat_messages ADD COLUMN model TEXT;
