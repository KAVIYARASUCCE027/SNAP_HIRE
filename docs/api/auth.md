# Auth Service API

The Auth Service manages identity, registration, JWT issuance, and refresh token rotation. It is accessible through the Gateway on port `8080`.

## Base Path: `/api/v1/auth`

### 1. Register User
**POST** `/api/v1/auth/register`
- **Access**: Public
- **Description**: Registers a new user. The default assigned role is `CANDIDATE`. Passwords are encrypted before storage.
- **Request Body**:
  ```json
  {
    "email": "candidate@example.com",
    "password": "StrongPassword123!"
  }
  ```
- **Response** (201 Created):
  ```json
  {
    "id": "uuid",
    "email": "candidate@example.com",
    "role": "CANDIDATE",
    "status": "ACTIVE"
  }
  ```

### 2. Login
**POST** `/api/v1/auth/login`
- **Access**: Public
- **Description**: Authenticates a user and issues access/refresh tokens.
- **Request Body**:
  ```json
  {
    "email": "candidate@example.com",
    "password": "StrongPassword123!"
  }
  ```
- **Response** (200 OK):
  - **Body**:
    ```json
    {
      "accessToken": "eyJhbGciOiJIUzI1NiJ9..."
    }
    ```
  - **Cookies**: `refresh_token` (HttpOnly, Path=/api/v1/auth)

### 3. Refresh Token
**POST** `/api/v1/auth/refresh`
- **Access**: Public (Requires valid `refresh_token` cookie)
- **Description**: Uses a valid refresh token to issue a new access token and rotates the refresh token.
- **Response** (200 OK):
  - **Body**: New access token
  - **Cookies**: New `refresh_token`

### 4. Logout
**POST** `/api/v1/auth/logout`
- **Access**: Public (Uses `refresh_token` cookie)
- **Description**: Revokes the refresh token stored in the cookie and instructs the browser to clear it.
- **Response** (200 OK)

### 5. Current User (Me)
**GET** `/api/v1/auth/me`
- **Access**: Protected (Requires valid Access Token)
- **Description**: Returns the currently authenticated user's details.
- **Headers**: `Authorization: Bearer <access_token>`
- **Response** (200 OK):
  ```json
  {
    "id": "uuid",
    "email": "candidate@example.com",
    "role": "CANDIDATE",
    "status": "ACTIVE"
  }
  ```

## Error Handling
Standard error contracts apply. Common errors:
- `EMAIL_ALREADY_EXISTS` (409 Conflict)
- `INVALID_CREDENTIALS` (401 Unauthorized)
- `ACCOUNT_DISABLED` (403 Forbidden)
- `INVALID_REFRESH_TOKEN` (401 Unauthorized)
