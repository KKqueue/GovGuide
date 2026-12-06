-- The application or acknowledgement number the official site gave the person, so they can find it again.
ALTER TABLE tracking_record ADD COLUMN reference_number VARCHAR(100);
