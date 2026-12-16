ALTER TABLE fmeas ADD COLUMN process_family text;
ALTER TABLE fmea_rating_profiles ADD COLUMN show_rpn boolean NOT NULL DEFAULT true;
