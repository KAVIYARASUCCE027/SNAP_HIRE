"""
Degree/branch alias dictionary, used to extract structured education signals from a resume's text
here in ats-service. Canonical values are kept identical to job-service's Java
QualificationExtractor (Services-folder/job-service/.../service/parser/QualificationExtractor.java),
which extracts the same signals from a job's free-text qualifications — the ATS scoring engine
compares one side's output against the other's, so both must agree on what "BTech" or "CSE" means.
If you change one copy, change the other.
"""

# alias (lowercase) -> canonical degree label
DEGREE_ALIASES: dict[str, str] = {}
for canonical, aliases in [
    ("BTech", ["btech", "b.tech", "b.tech.", "bachelor of technology"]),
    ("BE", ["be", "b.e", "b.e.", "bachelor of engineering"]),
    ("MTech", ["mtech", "m.tech", "m.tech.", "master of technology"]),
    ("ME", ["me", "m.e", "m.e.", "master of engineering"]),
    ("BSc", ["bsc", "b.sc", "b.sc.", "bachelor of science"]),
    ("MSc", ["msc", "m.sc", "m.sc.", "master of science"]),
    ("BCA", ["bca", "bachelor of computer applications"]),
    ("MCA", ["mca", "master of computer applications"]),
    ("MBA", ["mba", "master of business administration"]),
    ("PhD", ["phd", "ph.d", "ph.d.", "doctorate"]),
    ("Diploma", ["diploma"]),
    ("Bachelor's", ["bachelor's degree", "bachelors degree", "bachelor degree", "undergraduate degree"]),
    ("Master's", ["master's degree", "masters degree", "master degree", "postgraduate degree"]),
]:
    for alias in aliases:
        DEGREE_ALIASES[alias] = canonical

# alias (lowercase) -> canonical branch label
BRANCH_ALIASES: dict[str, str] = {}
for canonical, aliases in [
    ("CSE", ["cse", "computer science", "computer science and engineering", "computer science engineering"]),
    ("IT", ["information technology"]),
    ("ECE", ["ece", "electronics and communication", "electronics & communication", "electronics and communication engineering"]),
    ("EEE", ["eee", "electrical and electronics", "electrical & electronics"]),
    ("EE", ["electrical engineering"]),
    ("Mechanical", ["mechanical", "mechanical engineering"]),
    ("Civil", ["civil", "civil engineering"]),
    ("IS", ["information systems", "information science"]),
    ("AI/ML", ["artificial intelligence", "machine learning", "ai and ml", "ai & ml", "aiml"]),
    ("Data Science", ["data science"]),
]:
    for alias in aliases:
        BRANCH_ALIASES[alias] = canonical
