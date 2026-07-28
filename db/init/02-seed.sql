INSERT INTO users (name, email) VALUES
    ('Ada Lovelace',      'ada@example.com'),
    ('Alan Turing',       'alan@example.com'),
    ('Grace Hopper',      'grace@example.com'),
    ('Katherine Johnson', 'katherine@example.com'),
    ('Linus Torvalds',    'linus@example.com');

INSERT INTO products (name, price) VALUES
    ('Mechanical Keyboard', 129.99),
    ('Wireless Mouse',       49.50),
    ('27" Monitor',         299.00),
    ('USB-C Hub',            39.95),
    ('Laptop Stand',         59.00),
    ('Noise-Cancelling Headphones', 199.00);

INSERT INTO orders (user_id, status, created_at) VALUES
    (1, 'completed', now() - interval '30 days'),
    (1, 'completed', now() - interval '20 days'),
    (2, 'completed', now() - interval '18 days'),
    (2, 'pending',   now() - interval '2 days'),
    (3, 'completed', now() - interval '15 days'),
    (3, 'completed', now() - interval '10 days'),
    (3, 'cancelled', now() - interval '9 days'),
    (4, 'completed', now() - interval '7 days'),
    (4, 'completed', now() - interval '5 days'),
    (5, 'completed', now() - interval '4 days'),
    (5, 'pending',   now() - interval '1 day'),
    (5, 'completed', now());

INSERT INTO order_items (order_id, product_id, quantity) VALUES
    (1, 1, 1), (1, 2, 1),
    (2, 3, 2),
    (3, 4, 3), (3, 2, 1),
    (4, 5, 1),
    (5, 6, 1), (5, 1, 1),
    (6, 2, 2),
    (7, 3, 1),
    (8, 4, 1), (8, 5, 1), (8, 6, 1),
    (9, 1, 1),
    (10, 2, 1), (10, 3, 1),
    (11, 6, 2),
    (12, 5, 1);
