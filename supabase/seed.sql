-- Seed data for local development.
-- VTU, one college, CSE, and BCS501 with its 5 units and topics
-- (copied from the original prototype's syllabus.json; source PDF: docs/sources/BCS501-syllabus.pdf).

insert into public.universities (id, name, short_name) values
  ('00000000-0000-0000-0000-000000000001', 'Visvesvaraya Technological University', 'VTU');

insert into public.colleges (id, university_id, name, code) values
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001',
   'Rao Bahadur Y Mahabaleswarappa Engineering College', 'RYMEC');

insert into public.programs (id, university_id, code, name) values
  ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001',
   'CSE', 'Computer Science and Engineering');

insert into public.subjects (id, university_id, code, name, scheme_year, branch, semester) values
  ('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001',
   'BCS501', 'Software Engineering & Project Management', 2022, 'CSE', 5);

insert into public.syllabus_units (subject_id, unit_no, title) values
  ('00000000-0000-0000-0000-000000000004', 1, 'Software and Software Engineering; Process Models'),
  ('00000000-0000-0000-0000-000000000004', 2, 'Understanding Requirements; Requirements Modeling'),
  ('00000000-0000-0000-0000-000000000004', 3, 'Agile Development; Principles that guide practice'),
  ('00000000-0000-0000-0000-000000000004', 4, 'Introduction to Project Management; Project Evaluation'),
  ('00000000-0000-0000-0000-000000000004', 5, 'Software Quality; Software Project Estimation');

insert into public.syllabus_topics (unit_id, name)
select u.id, t.name
from (values
  (1, 'The nature of Software'),
  (1, 'The unique nature of WebApps'),
  (1, 'Software Engineering'),
  (1, 'The software Process'),
  (1, 'Software Engineering Practice'),
  (1, 'Software Myths'),
  (1, 'A generic process model'),
  (1, 'Process assessment and improvement'),
  (1, 'Prescriptive process models'),
  (1, 'Waterfall model'),
  (1, 'Incremental process models'),
  (1, 'Evolutionary process models'),
  (1, 'Concurrent models'),
  (1, 'Specialized process models'),
  (1, 'Unified Process'),
  (1, 'Personal and Team process models'),
  (2, 'Requirements Engineering'),
  (2, 'Establishing the ground work'),
  (2, 'Eliciting Requirements'),
  (2, 'Developing use cases'),
  (2, 'Building the requirements model'),
  (2, 'Negotiating Requirements'),
  (2, 'Validating Requirements'),
  (2, 'Requirement Analysis'),
  (2, 'Scenario based modeling'),
  (2, 'UML models that supplement the Use Case'),
  (2, 'Data modeling Concepts'),
  (2, 'Class-Based Modeling'),
  (2, 'Flow oriented Modeling'),
  (2, 'Behavioral Modeling'),
  (3, 'What is Agility'),
  (3, 'Agility and the cost of change'),
  (3, 'What is an agile Process'),
  (3, 'Extreme Programming (XP)'),
  (3, 'Other Agile Process Models'),
  (3, 'A tool set for Agile process'),
  (3, 'Software Engineering Knowledge'),
  (3, 'Core principles'),
  (3, 'Principles that guide each framework activity'),
  (4, 'Project and Importance of Project Management'),
  (4, 'Contract Management'),
  (4, 'Activities Covered by Software Project Management'),
  (4, 'Plans, Methods and Methodologies'),
  (4, 'Some ways of categorizing Software Projects'),
  (4, 'Stakeholders'),
  (4, 'Setting Objectives'),
  (4, 'Business Case'),
  (4, 'Project Success and Failure'),
  (4, 'Management and Management Control'),
  (4, 'Project Management life cycle'),
  (4, 'Traditional versus Modern Project Management Practices'),
  (4, 'Evaluation of Individual projects'),
  (4, 'Cost-benefit Evaluation Techniques'),
  (4, 'Risk Evaluation'),
  (5, 'The place of software quality in project planning'),
  (5, 'Importance of software quality'),
  (5, 'Defining software quality'),
  (5, 'Software quality models'),
  (5, 'Product versus process quality management'),
  (5, 'Observations on Estimation'),
  (5, 'Decomposition Techniques'),
  (5, 'Empirical Estimation Models')
) as t (unit_no, name)
join public.syllabus_units u
  on u.subject_id = '00000000-0000-0000-0000-000000000004' and u.unit_no = t.unit_no;

-- Topic keywords for BCS501: the prototype's extra keywords (the original prototype's tagger.py
-- EXTRA_KEYWORDS), moved from unit level to the topic they belong to.
update public.syllabus_topics t set keywords = k.keywords
from (values
  ('Evolutionary process models', array['spiral', 'evolutionary process']),
  ('A generic process model', array['process framework']),
  ('The nature of Software', array['application domain']),
  ('The unique nature of WebApps', array['webapp']),
  ('Software Myths', array['myth']),
  ('Software Engineering Practice', array['hooker']),
  ('The software Process', array['software process']),
  ('Developing use cases', array['use case']),
  ('Class-Based Modeling', array['crc', 'class responsibility collaborator', 'analysis class']),
  ('Eliciting Requirements', array['qfd', 'quality function deployment', 'elicitation', 'elicit']),
  ('Building the requirements model', array['analysis model', 'requirement modeling']),
  ('UML models that supplement the Use Case', array['activity diagram']),
  ('Establishing the ground work', array['groundwork']),
  ('Validating Requirements', array['validate requirement']),
  ('Behavioral Modeling', array['behavioral model']),
  ('Scenario based modeling', array['scenario based model']),
  ('Requirements Engineering', array['requirement engineering']),
  ('What is Agility', array['agile', 'agility']),
  ('Other Agile Process Models', array['scrum', 'adaptive software development']),
  ('Extreme Programming (XP)', array['xp', 'extreme programming', 'extremes programming']),
  ('Principles that guide each framework activity', array['planning principle', 'communication principle', 'principle that guide', 'design modeling principle', 'principle in coding']),
  ('Project and Importance of Project Management', array['project management', 'contrast of software project']),
  ('Activities Covered by Software Project Management', array['iso 12207', 'iso12207', 'activity planning']),
  ('Setting Objectives', array['smart objective']),
  ('Some ways of categorizing Software Projects', array['categories of software project']),
  ('Contract Management', array['outsourced']),
  ('Cost-benefit Evaluation Techniques', array['cost benefit']),
  ('Risk Evaluation', array['risk evaluation']),
  ('Evaluation of Individual projects', array['individual project']),
  ('Project Management life cycle', array['software development life cycle']),
  ('Management and Management Control', array['management involve']),
  ('Importance of software quality', array['quality']),
  ('Product versus process quality management', array['quality management', 'iso 9001', 'bseniso9001', 'bseniso', 'cmm', 'seicmm', 'capability process']),
  ('Software quality models', array['iso 9126', 'mccall', 'garvin', 'dromey', 'boehms model']),
  ('Empirical Estimation Models', array['cocomo', 'automated estimation']),
  ('Observations on Estimation', array['estimation', 'estimation technique']),
  ('Decomposition Techniques', array['decomposition technique', 'sizing', 'siting']),
  ('Defining software quality', array['software reliability']),
  ('The place of software quality in project planning', array['place of software quality'])
) as k (name, keywords)
join public.syllabus_units u on u.subject_id = '00000000-0000-0000-0000-000000000004'
where t.unit_id = u.id and t.name = k.name;

-- Credits from the 2022 scheme (change request #18).
update public.subjects set credits = 4 where code = 'BCS501' and scheme_year = 2022;
