# Employee Registration Form (Express + MongoDB)

A web form for collecting employee information (Employee ID, Full Name, Email Address, Phone Number, Department, and Address) and storing submissions in MongoDB.

## Prerequisites

- [Node.js](https://nodejs.org/) (v18+)
- A running MongoDB instance (local MongoDB Community Server or a [MongoDB Atlas](https://www.mongodb.com/atlas) cluster)

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure `.env` (already created from `.env.example`):
   ```env
   PORT=3000
   MONGODB_URI=mongodb://127.0.0.1:27017/employee_forms
   ```
   Replace `MONGODB_URI` with your MongoDB Atlas connection string if you are not running MongoDB locally.

3. Start the server:
   ```bash
   npm start
   ```

4. Open `http://localhost:3000` in your browser.
