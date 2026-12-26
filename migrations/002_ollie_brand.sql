alter table journal_entries alter column source_app set default 'ollie';
alter table personal_memories alter column source_app set default 'ollie';
update journal_entries set source_app = 'ollie' where source_app = 'olmec';
update personal_memories set source_app = 'ollie' where source_app = 'olmec';
