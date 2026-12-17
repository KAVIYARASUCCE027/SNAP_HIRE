"""
Canonical skill tokens + aliases, used both to structure a parsed resume (tag detected skills by
category) and to normalize skill names when matching a resume against a job's required/preferred
skills — so "JavaScript"/"Javascript"/"JS"/"ECMAScript" are recognized as the same skill on both
sides of that comparison. Deterministic by design: the ATS engine must never "invent" or
fuzzy-guess a skill match an LLM merely thinks is plausible.

This is a Python port of the same dictionary defined for resume-service in Java (see
Services-folder/resume-service's git history — the Java copy was removed once resume parsing
moved here) and previously sketched for ai-service in TypeScript. Since resume parsing and ATS
scoring both now live in this one Python service, there is exactly one copy — no cross-language
drift to guard against, unlike the qualifications dictionary duplication the codebase still has
with job-service (see qualifications_dictionary.py).
"""

CATEGORY_PROGRAMMING_LANGUAGE = "PROGRAMMING_LANGUAGE"
CATEGORY_FRAMEWORK = "FRAMEWORK"
CATEGORY_DATABASE = "DATABASE"
CATEGORY_CLOUD = "CLOUD"
CATEGORY_TOOL = "TOOL"
CATEGORY_OTHER = "OTHER"

# (canonical, category, [aliases]) — aliases are matched case-insensitively.
_SKILLS = [
    ("JavaScript", CATEGORY_PROGRAMMING_LANGUAGE, ["javascript", "js", "ecmascript", "es6", "es2015"]),
    ("TypeScript", CATEGORY_PROGRAMMING_LANGUAGE, ["typescript", "ts"]),
    ("Java", CATEGORY_PROGRAMMING_LANGUAGE, ["java"]),
    ("Python", CATEGORY_PROGRAMMING_LANGUAGE, ["python", "python3", "py"]),
    ("C++", CATEGORY_PROGRAMMING_LANGUAGE, ["c++", "cpp"]),
    ("C", CATEGORY_PROGRAMMING_LANGUAGE, ["c programming", "c language"]),
    ("C#", CATEGORY_PROGRAMMING_LANGUAGE, ["c#", "csharp", "c sharp"]),
    ("Go", CATEGORY_PROGRAMMING_LANGUAGE, ["golang", "go lang"]),
    ("Rust", CATEGORY_PROGRAMMING_LANGUAGE, ["rust", "rustlang"]),
    ("Kotlin", CATEGORY_PROGRAMMING_LANGUAGE, ["kotlin"]),
    ("Swift", CATEGORY_PROGRAMMING_LANGUAGE, ["swift"]),
    ("PHP", CATEGORY_PROGRAMMING_LANGUAGE, ["php"]),
    ("Ruby", CATEGORY_PROGRAMMING_LANGUAGE, ["ruby"]),
    ("Scala", CATEGORY_PROGRAMMING_LANGUAGE, ["scala"]),
    ("R", CATEGORY_PROGRAMMING_LANGUAGE, ["r programming", "r language"]),

    ("Spring Boot", CATEGORY_FRAMEWORK, ["spring boot", "springboot", "spring-boot"]),
    ("Spring", CATEGORY_FRAMEWORK, ["spring framework", "spring"]),
    ("React", CATEGORY_FRAMEWORK, ["react", "react.js", "reactjs"]),
    ("Angular", CATEGORY_FRAMEWORK, ["angular", "angularjs", "angular.js"]),
    ("Vue", CATEGORY_FRAMEWORK, ["vue", "vue.js", "vuejs"]),
    ("Node.js", CATEGORY_FRAMEWORK, ["node.js", "nodejs", "node"]),
    ("Express", CATEGORY_FRAMEWORK, ["express", "express.js", "expressjs"]),
    ("Django", CATEGORY_FRAMEWORK, ["django"]),
    ("Flask", CATEGORY_FRAMEWORK, ["flask"]),
    ("FastAPI", CATEGORY_FRAMEWORK, ["fastapi", "fast api"]),
    (".NET", CATEGORY_FRAMEWORK, [".net", "dotnet", "asp.net", "asp.net core"]),
    ("Next.js", CATEGORY_FRAMEWORK, ["next.js", "nextjs"]),
    ("Hibernate", CATEGORY_FRAMEWORK, ["hibernate"]),
    ("jQuery", CATEGORY_FRAMEWORK, ["jquery"]),

    ("MySQL", CATEGORY_DATABASE, ["mysql"]),
    ("PostgreSQL", CATEGORY_DATABASE, ["postgresql", "postgres", "psql"]),
    ("MongoDB", CATEGORY_DATABASE, ["mongodb", "mongo"]),
    ("Redis", CATEGORY_DATABASE, ["redis"]),
    ("SQL", CATEGORY_DATABASE, ["sql"]),
    ("Oracle DB", CATEGORY_DATABASE, ["oracle database", "oracle db", "oracle sql"]),
    ("SQL Server", CATEGORY_DATABASE, ["sql server", "mssql", "ms sql"]),
    ("Cassandra", CATEGORY_DATABASE, ["cassandra"]),
    ("DynamoDB", CATEGORY_DATABASE, ["dynamodb", "dynamo db"]),
    ("Elasticsearch", CATEGORY_DATABASE, ["elasticsearch", "elastic search"]),
    ("SQLite", CATEGORY_DATABASE, ["sqlite"]),

    ("AWS", CATEGORY_CLOUD, ["aws", "amazon web services"]),
    ("Azure", CATEGORY_CLOUD, ["azure", "microsoft azure"]),
    ("GCP", CATEGORY_CLOUD, ["gcp", "google cloud", "google cloud platform"]),
    ("S3", CATEGORY_CLOUD, ["s3", "amazon s3"]),
    ("EC2", CATEGORY_CLOUD, ["ec2", "amazon ec2"]),
    ("Lambda", CATEGORY_CLOUD, ["lambda", "aws lambda"]),
    ("Kubernetes", CATEGORY_CLOUD, ["kubernetes", "k8s"]),
    ("Docker", CATEGORY_CLOUD, ["docker"]),
    ("Terraform", CATEGORY_CLOUD, ["terraform"]),
    ("Heroku", CATEGORY_CLOUD, ["heroku"]),

    ("Git", CATEGORY_TOOL, ["git"]),
    ("GitHub", CATEGORY_TOOL, ["github"]),
    ("GitLab", CATEGORY_TOOL, ["gitlab"]),
    ("Jenkins", CATEGORY_TOOL, ["jenkins"]),
    ("CI/CD", CATEGORY_TOOL, ["ci/cd", "ci cd", "continuous integration", "continuous deployment"]),
    ("Jira", CATEGORY_TOOL, ["jira"]),
    ("Postman", CATEGORY_TOOL, ["postman"]),
    ("Maven", CATEGORY_TOOL, ["maven"]),
    ("Gradle", CATEGORY_TOOL, ["gradle"]),
    ("Webpack", CATEGORY_TOOL, ["webpack"]),
    ("Linux", CATEGORY_TOOL, ["linux", "unix"]),
    ("Figma", CATEGORY_TOOL, ["figma"]),
    ("RabbitMQ", CATEGORY_TOOL, ["rabbitmq", "rabbit mq"]),
    ("Kafka", CATEGORY_TOOL, ["kafka", "apache kafka"]),

    ("REST API", CATEGORY_OTHER, ["rest api", "restful api", "rest apis", "restful", "rest"]),
    ("GraphQL", CATEGORY_OTHER, ["graphql"]),
    ("Microservices", CATEGORY_OTHER, ["microservices", "microservice architecture"]),
    ("System Design", CATEGORY_OTHER, ["system design"]),
    ("Data Structures", CATEGORY_OTHER, ["data structures", "dsa"]),
    ("Algorithms", CATEGORY_OTHER, ["algorithms", "algorithm design"]),
    ("Machine Learning", CATEGORY_OTHER, ["machine learning", "ml"]),
    ("Agile", CATEGORY_OTHER, ["agile", "scrum"]),
    ("HTML", CATEGORY_OTHER, ["html", "html5"]),
    ("CSS", CATEGORY_OTHER, ["css", "css3"]),
    ("Tailwind CSS", CATEGORY_OTHER, ["tailwind", "tailwind css", "tailwindcss"]),
]

# alias (lowercase) -> (canonical, category)
ALIAS_TO_SKILL: dict[str, tuple[str, str]] = {
    alias.lower(): (canonical, category)
    for canonical, category, aliases in _SKILLS
    for alias in aliases
}

# canonical -> category, for quick lookup once a skill name is already known (e.g. a job's
# recruiter-entered skills list, which isn't run through alias matching — it's already canonical
# input, just needs categorizing... though in practice we match those via ALIAS_TO_SKILL too,
# since a recruiter might type "Node" instead of "Node.js").
CANONICAL_SKILLS: set[str] = {canonical for canonical, _, _ in _SKILLS}


def normalize_skill(raw: str) -> str:
    """Maps any known alias to its canonical form; unrecognized input passes through unchanged
    (trimmed) so skills outside the dictionary still participate in exact-match comparison."""
    key = raw.strip().lower()
    if key in ALIAS_TO_SKILL:
        return ALIAS_TO_SKILL[key][0]
    return raw.strip()
