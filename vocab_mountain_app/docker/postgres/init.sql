-- Vocab Mountain PostgreSQL Initial Schema

CREATE TABLE IF NOT EXISTS groups (
    id SERIAL PRIMARY KEY,
    group_number INTEGER NOT NULL UNIQUE,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(255) NOT NULL,
    test_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS words (
    id SERIAL PRIMARY KEY,
    group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,
    group_number INTEGER NOT NULL,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(255) NOT NULL,
    pronunciation_url TEXT,
    tooltip TEXT,
    description_html TEXT NOT NULL,
    order_index INTEGER NOT NULL,
    notes TEXT DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS word_reviews (
    id SERIAL PRIMARY KEY,
    word_id INTEGER REFERENCES words(id) ON DELETE CASCADE,
    day_number INTEGER NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'W', -- 'G', 'R', 'W'
    bookmarked BOOLEAN NOT NULL DEFAULT FALSE,
    review_count INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_word_day UNIQUE (word_id, day_number)
);

CREATE TABLE IF NOT EXISTS user_settings (
    id SERIAL PRIMARY KEY,
    current_day INTEGER NOT NULL DEFAULT 34,
    filter_show VARCHAR(50) NOT NULL DEFAULT 'all',
    filter_order VARCHAR(50) NOT NULL DEFAULT 'default',
    close_def_on_nav BOOLEAN NOT NULL DEFAULT FALSE,
    center_def BOOLEAN NOT NULL DEFAULT TRUE,
    show_prev_color BOOLEAN NOT NULL DEFAULT TRUE,
    auto_advance BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_words_group ON words(group_number);
CREATE INDEX IF NOT EXISTS idx_reviews_word_day ON word_reviews(word_id, day_number);
CREATE INDEX IF NOT EXISTS idx_reviews_day_status ON word_reviews(day_number, status);

-- Insert default user settings if none exist
INSERT INTO user_settings (id, current_day, filter_show, filter_order, close_def_on_nav, center_def, show_prev_color, auto_advance)
VALUES (1, 34, 'all', 'default', false, true, true, true)
ON CONFLICT (id) DO NOTHING;

