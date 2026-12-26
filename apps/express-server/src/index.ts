import express from "express";
import { createClient } from "redis";
import cors from "cors";

const app = express();
app.use(express.json());
app.use(cors());

const redisClient = createClient();
const submissions = new Map<string, { count: number; started: number }>();

redisClient.on("error", (err) => console.log("Redis Client Error", err));

app.post("/submit", async (req, res) => {
  const { code, language, roomId, input, userId } = req.body;
  if (!userId || !roomId || typeof code !== "string" || typeof input !== "string") {
    res.status(400).send("Invalid submission");
    return;
  }

  const submissionId = `submission-${Date.now()}-${roomId}`;

  console.log(`Received submission from room ${roomId}`);

  try {
    if (!(await redisClient.sIsMember(`room:${roomId}:users`, userId))) {
      res.status(403).send("User is not in this room");
      return;
    }

    const now = Date.now();
    const limit = submissions.get(userId);
    if (limit && now - limit.started < 60_000 && limit.count >= 5) {
      res.status(429).send("Too many submissions");
      return;
    }
    if (!limit || now - limit.started >= 60_000) {
      submissions.set(userId, { count: 1, started: now });
    } else {
      limit.count++;
    }

    // Push submission to Redis
    await redisClient.lPush(
      "problems",
      JSON.stringify({ code, language, roomId, submissionId, input })
    );

    console.log(
      `Submission pushed to Redis for: ${roomId}  and problem id: ${submissionId}`
    );

    res.status(200).send("Submission received and stored");
  } catch (error) {
    console.log(error);
    res.status(500).send("Failed to store submission");
  }
});

const server = app.listen(3000, '0.0.0.0', () => {
  console.log("Express Server Listening on port 3000");
});

async function main() {
  try {
    await redisClient.connect();

    console.log("Redis Client Connected");
  } catch (error) {
    console.log("Failed to connect to Redis", error);
  }
}

main();
