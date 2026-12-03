-- 5th semester CSE subjects (change request #10): CN, TOC, UNIX (elective) and RMIPR.
-- Units and topics from the official VTU syllabus PDFs in docs/sources/
-- (CSE-5th-sem-syllabus.pdf pp. 4-11, 22-25; BRMK557-RMIPR-syllabus.pdf). Safe to run more than once.
-- Live project: paste into the Supabase SQL Editor once, after the migrations.

update public.subjects set kind = 'core' where code = 'BCS501' and scheme_year = 2022;

-- BCS502 Computer Networks
insert into public.subjects (id, university_id, code, name, scheme_year, branch, semester, kind, elective_group) values
  ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'BCS502', 'Computer Networks', 2022, 'CSE', 5, 'core', null)
on conflict (university_id, scheme_year, code) do nothing;
insert into public.syllabus_units (subject_id, unit_no, title) values
  ('00000000-0000-0000-0000-000000000005', 1, 'Introduction; Physical Layer; Switching'),
  ('00000000-0000-0000-0000-000000000005', 2, 'Data Link Layer'),
  ('00000000-0000-0000-0000-000000000005', 3, 'Network Layer'),
  ('00000000-0000-0000-0000-000000000005', 4, 'Transport Layer'),
  ('00000000-0000-0000-0000-000000000005', 5, 'Application Layer')
on conflict (subject_id, unit_no) do nothing;
insert into public.syllabus_topics (unit_id, name)
select u.id, t.name
from (values
  (1, 'Data Communications'),
  (1, 'Networks and Network Types'),
  (1, 'Protocol Layering'),
  (1, 'TCP/IP Protocol Suite'),
  (1, 'The OSI Model'),
  (1, 'Transmission Media: Guided Media'),
  (1, 'Unguided Media: Wireless'),
  (1, 'Packet Switching and its Types'),
  (2, 'Error Detection and Correction: Block Coding'),
  (2, 'Cyclic Codes'),
  (2, 'Checksum'),
  (2, 'DLC Services: Framing'),
  (2, 'Flow Control and Error Control'),
  (2, 'Connectionless and Connection-Oriented Services'),
  (2, 'Data Link Layer Protocols'),
  (2, 'High-Level Data Link Control (HDLC)'),
  (2, 'Point-to-Point Protocol (PPP)'),
  (2, 'Media Access Control: Random Access'),
  (2, 'Media Access Control: Controlled Access'),
  (3, 'Network Layer Services'),
  (3, 'Packet Switching at the Network Layer'),
  (3, 'IPv4 Addresses'),
  (3, 'IPv4 Datagram'),
  (3, 'IPv6 Datagram'),
  (3, 'Introduction to Routing Algorithms'),
  (3, 'Distance Vector Routing (DVR)'),
  (3, 'Link State Routing (LSR)'),
  (3, 'Path Vector Routing (PVR)'),
  (3, 'Routing Information Protocol (RIP)'),
  (3, 'Open Shortest Path First (OSPF)'),
  (3, 'Border Gateway Protocol (BGP)'),
  (3, 'Multicast Routing: MOSPF'),
  (4, 'Transport-Layer Services and Protocols'),
  (4, 'User Datagram Protocol (UDP)'),
  (4, 'TCP Services and Features'),
  (4, 'TCP Segments'),
  (4, 'TCP Connections'),
  (4, 'TCP Flow Control'),
  (4, 'TCP Error Control'),
  (4, 'TCP Congestion Control'),
  (5, 'Client-Server Programming'),
  (5, 'World Wide Web and HTTP'),
  (5, 'File Transfer Protocol (FTP)'),
  (5, 'Electronic Mail'),
  (5, 'Domain Name System (DNS)'),
  (5, 'TELNET'),
  (5, 'Secure Shell (SSH)')
) as t(unit_no, name)
join public.syllabus_units u on u.subject_id = '00000000-0000-0000-0000-000000000005' and u.unit_no = t.unit_no
on conflict (unit_id, name) do nothing;

-- BCS503 Theory of Computation
insert into public.subjects (id, university_id, code, name, scheme_year, branch, semester, kind, elective_group) values
  ('00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'BCS503', 'Theory of Computation', 2022, 'CSE', 5, 'core', null)
on conflict (university_id, scheme_year, code) do nothing;
insert into public.syllabus_units (subject_id, unit_no, title) values
  ('00000000-0000-0000-0000-000000000006', 1, 'Finite Automata'),
  ('00000000-0000-0000-0000-000000000006', 2, 'Regular Expressions and Regular Languages'),
  ('00000000-0000-0000-0000-000000000006', 3, 'Context-Free Grammars and Pushdown Automata'),
  ('00000000-0000-0000-0000-000000000006', 4, 'Properties of Context-Free Languages'),
  ('00000000-0000-0000-0000-000000000006', 5, 'Turing Machines and Undecidability')
on conflict (subject_id, unit_no) do nothing;
insert into public.syllabus_topics (unit_id, name)
select u.id, t.name
from (values
  (1, 'Introduction to Finite Automata'),
  (1, 'Structural Representations'),
  (1, 'Automata and Complexity'),
  (1, 'Central Concepts of Automata Theory'),
  (1, 'Deterministic Finite Automata (DFA)'),
  (1, 'Nondeterministic Finite Automata (NFA)'),
  (1, 'An Application: Text Search'),
  (1, 'Finite Automata with Epsilon-Transitions'),
  (2, 'Regular Expressions'),
  (2, 'Finite Automata and Regular Expressions'),
  (2, 'Proving Languages not to be Regular'),
  (2, 'Closure Properties of Regular Languages'),
  (2, 'Equivalence and Minimization of Automata'),
  (2, 'Applications of Regular Expressions'),
  (3, 'Context-Free Grammars'),
  (3, 'Parse Trees'),
  (3, 'Ambiguity in Grammars and Languages'),
  (3, 'Definition of the Pushdown Automaton'),
  (3, 'The Languages of a PDA'),
  (3, 'Equivalence of PDAs and CFGs'),
  (3, 'Deterministic Pushdown Automata'),
  (4, 'Normal Forms for Context-Free Grammars'),
  (4, 'The Pumping Lemma for Context-Free Languages'),
  (4, 'Closure Properties of Context-Free Languages'),
  (5, 'Problems That Computers Cannot Solve'),
  (5, 'The Turing Machine'),
  (5, 'Programming Techniques for Turing Machines'),
  (5, 'Extensions to the Basic Turing Machine'),
  (5, 'Undecidability: A Language That Is Not Recursively Enumerable')
) as t(unit_no, name)
join public.syllabus_units u on u.subject_id = '00000000-0000-0000-0000-000000000006' and u.unit_no = t.unit_no
on conflict (unit_id, name) do nothing;

-- BCS515C Unix System Programming
insert into public.subjects (id, university_id, code, name, scheme_year, branch, semester, kind, elective_group) values
  ('00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000001', 'BCS515C', 'Unix System Programming', 2022, 'CSE', 5, 'elective', 'PE-1')
on conflict (university_id, scheme_year, code) do nothing;
insert into public.syllabus_units (subject_id, unit_no, title) values
  ('00000000-0000-0000-0000-000000000007', 1, 'Introduction to Unix; Unix Files and Commands'),
  ('00000000-0000-0000-0000-000000000007', 2, 'File Permissions, the Shell and Shell Programming'),
  ('00000000-0000-0000-0000-000000000007', 3, 'Unix Standardization, File I/O and the Process Environment'),
  ('00000000-0000-0000-0000-000000000007', 4, 'Process Control and Interprocess Communication'),
  ('00000000-0000-0000-0000-000000000007', 5, 'Signals and Daemon Processes')
on conflict (subject_id, unit_no) do nothing;
insert into public.syllabus_topics (unit_id, name)
select u.id, t.name
from (values
  (1, 'Unix Architecture and Components'),
  (1, 'Features of Unix'),
  (1, 'POSIX and the Single Unix Specification'),
  (1, 'Unix Command Structure, Arguments and Options'),
  (1, 'Basic Unix Commands (echo, printf, ls, who, date, passwd, cal)'),
  (1, 'Internal and External Commands; the type Command'),
  (1, 'The Root Login and the su Command'),
  (1, 'Unix File Names, Types and Organization'),
  (1, 'Hidden Files and Standard Directories'),
  (1, 'The Home Directory and HOME Variable'),
  (1, 'The PATH Variable'),
  (1, 'Relative and Absolute Pathnames'),
  (1, 'Directory Commands (pwd, cd, mkdir, rmdir)'),
  (1, 'File Commands (cat, mv, rm, cp, wc, od)'),
  (2, 'File Attributes and ls Options'),
  (2, 'Changing File Permissions (relative and absolute)'),
  (2, 'Directory Permissions'),
  (2, 'The Shell''s Interpretive Cycle and Wild Cards'),
  (2, 'Standard Files and Redirection'),
  (2, 'Pipes'),
  (2, 'Basic and Extended Regular Expressions'),
  (2, 'grep and egrep'),
  (2, 'Ordinary and Environment Variables; .profile'),
  (2, 'read and readonly'),
  (2, 'Command Line Arguments'),
  (2, 'exit and Exit Status'),
  (2, 'Logical Operators for Conditional Execution'),
  (2, 'The test Command'),
  (2, 'if, while, for and case Statements'),
  (2, 'set and shift Commands; Positional Parameters'),
  (2, 'Here Document (<<) and trap'),
  (3, 'Unix Standardization and Implementations'),
  (3, 'File I/O: open, creat, read, write, close'),
  (3, 'The fcntl Function'),
  (3, 'Directories: mkdir, rmdir, chdir, fchdir, getcwd'),
  (3, 'Device Special Files'),
  (3, 'The main Function and Process Termination'),
  (3, 'Command-Line Arguments and the Environment List'),
  (3, 'Memory Layout of a C Program'),
  (3, 'Shared Libraries and Memory Allocation'),
  (3, 'Environment Variables'),
  (3, 'setjmp and longjmp'),
  (3, 'getrlimit and setrlimit'),
  (4, 'Process Identifiers'),
  (4, 'fork and vfork'),
  (4, 'exit, wait, waitpid, wait3 and wait4'),
  (4, 'Race Conditions'),
  (4, 'exec Functions'),
  (4, 'Overview of IPC Methods'),
  (4, 'Pipes, popen and pclose'),
  (4, 'Coprocesses'),
  (4, 'FIFOs'),
  (4, 'System V IPC'),
  (4, 'Message Queues'),
  (4, 'Semaphores'),
  (4, 'Shared Memory'),
  (4, 'Client-Server Properties'),
  (4, 'Passing File Descriptors'),
  (4, 'An Open Server'),
  (5, 'Signal Concepts'),
  (5, 'Signal Functions and SIGCLD Semantics'),
  (5, 'kill and raise'),
  (5, 'alarm and pause'),
  (5, 'Signal Sets and sigprocmask'),
  (5, 'sigpending and sigaction'),
  (5, 'sigsetjmp and siglongjmp'),
  (5, 'sigsuspend, abort and system'),
  (5, 'sleep, nanosleep and clock_nanosleep'),
  (5, 'sigqueue and Job-Control Signals'),
  (5, 'Daemon Characteristics and Coding Rules'),
  (5, 'Error Logging'),
  (5, 'Daemon Client-Server Model')
) as t(unit_no, name)
join public.syllabus_units u on u.subject_id = '00000000-0000-0000-0000-000000000007' and u.unit_no = t.unit_no
on conflict (unit_id, name) do nothing;

-- BRMK557 Research Methodology & IPR
insert into public.subjects (id, university_id, code, name, scheme_year, branch, semester, kind, elective_group) values
  ('00000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000001', 'BRMK557', 'Research Methodology & IPR', 2022, 'CSE', 5, 'core', null)
on conflict (university_id, scheme_year, code) do nothing;
insert into public.syllabus_units (subject_id, unit_no, title) values
  ('00000000-0000-0000-0000-000000000008', 1, 'Introduction to Research; Research Ethics'),
  ('00000000-0000-0000-0000-000000000008', 2, 'Literature Review, Technical Reading, Attributions and Citations'),
  ('00000000-0000-0000-0000-000000000008', 3, 'Intellectual Property; Patents'),
  ('00000000-0000-0000-0000-000000000008', 4, 'Copyrights and Trademarks'),
  ('00000000-0000-0000-0000-000000000008', 5, 'Industrial Designs; Geographical Indications; Case Studies')
on conflict (subject_id, unit_no) do nothing;
insert into public.syllabus_topics (unit_id, name)
select u.id, t.name
from (values
  (1, 'Meaning of Research'),
  (1, 'Objectives of Engineering Research'),
  (1, 'Motivation in Engineering Research'),
  (1, 'Types of Engineering Research'),
  (1, 'Finding and Solving a Worthwhile Problem'),
  (1, 'Ethics in Engineering Research'),
  (1, 'Types of Research Misconduct'),
  (1, 'Ethical Issues Related to Authorship'),
  (2, 'New and Existing Knowledge'),
  (2, 'Analysis and Synthesis of Prior Art'),
  (2, 'Bibliographic Databases (Web of Science, Google Scholar)'),
  (2, 'Effective Search'),
  (2, 'Conceptualizing Research'),
  (2, 'Critical and Creative Reading'),
  (2, 'Taking Notes While Reading'),
  (2, 'Reading Mathematics, Algorithms and Datasheets'),
  (2, 'Citations: Functions and Attributes'),
  (2, 'Impact of Title and Keywords on Citations'),
  (2, 'Knowledge Flow through Citation'),
  (2, 'Citing Datasets and Styles for Citations'),
  (2, 'Acknowledgments and Attributions'),
  (3, 'Role of IP in Economic and Cultural Development'),
  (3, 'IP Governance and IP as a Global Indicator of Innovation'),
  (3, 'History of IP in India and Major Amendments'),
  (3, 'Conditions for Obtaining Patent Protection'),
  (3, 'Rights Associated with Patents and their Enforcement'),
  (3, 'Inventions Eligible for Patenting and Non-Patentable Matters'),
  (3, 'Patent Infringements'),
  (3, 'Process of Patenting and Prior Art Search'),
  (3, 'Patent Application Forms, Filing and Jurisdiction'),
  (3, 'Publication, Opposition, Examination and Grant'),
  (3, 'Validity and Commercialization of a Patent'),
  (3, 'Patent Attorney/Agent and Worldwide Patents'),
  (3, 'Types of Patent Applications and Fee Structure'),
  (3, 'National Bodies Dealing with Patent Affairs; Utility Models'),
  (4, 'Classes of and Criteria for Copyright'),
  (4, 'Ownership and Copyrights of the Author'),
  (4, 'Copyright Infringement and the Fair Use Doctrine'),
  (4, 'Copyrights and the Internet; Non-Copyright Work'),
  (4, 'Copyright Registration, Symbol and Validity'),
  (4, 'Transfer of Copyrights, Adaptation and Joint Authorship'),
  (4, 'Copyright Society, Board and CEAC'),
  (4, 'International Copyright Agreements and Cases'),
  (4, 'Trademarks: Eligibility and Who Can Apply'),
  (4, 'Classification and Types of Trademarks'),
  (4, 'Trademark Registration Process and Prior Art Search'),
  (4, 'Case Law: Coca-Cola vs Bisleri'),
  (5, 'Industrial Designs: Eligibility and Design Rights'),
  (5, 'Registration and Protection Term of Industrial Designs'),
  (5, 'Non-Protectable Designs and Cancellation'),
  (5, 'Case Law: Apple vs Samsung'),
  (5, 'Geographical Indications: Ownership and Rights'),
  (5, 'GI Registration, Protection and Enforcement'),
  (5, 'Collective or Certification Marks'),
  (5, 'Patent Case Studies: Turmeric, Neem and Basmati'),
  (5, 'IP Organizations, Schemes and Programmes in India')
) as t(unit_no, name)
join public.syllabus_units u on u.subject_id = '00000000-0000-0000-0000-000000000008' and u.unit_no = t.unit_no
on conflict (unit_id, name) do nothing;

-- Credits from the official 2022 scheme (dataset/vtu/official/CSE-5th-sem-scheme-2022.pdf; change request #18).
update public.subjects set credits = 4 where code in ('BCS501', 'BCS502', 'BCS503') and scheme_year = 2022;
update public.subjects set credits = 3 where code in ('BCS515C', 'BRMK557') and scheme_year = 2022;
