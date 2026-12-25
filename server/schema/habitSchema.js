import mongoose from "mongoose";
import { clusterConnection } from "../config/dbConfig.js";

// Define the Schema for Habit
const habitSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: [true, "User ID is required"]
  },
  identityId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Identity",
    required: [true, "Identity ID is required"]
  },
  name: {
    type: String,
    required: [true, "Name is required"],
    trim: true
  },
  cueChangedAt: Date,
  cue: {type:String,trim:true,maxlength:100},
  privateHabit: {type:Boolean,default:false},
  totalVotes: {type: Number, min: 0},
  createdAt: {
    type: Date,
    default: Date.now
  },
  isArchived: {
    type: Boolean,
    default: false
  }
});

// Compound unique index on identityId and name
habitSchema.index({ identityId: 1, name: 1 }, { unique: true });

//for lightning speed query searching habits per user.
habitSchema.index({ userId: 1, isArchived: 1, _id: 1 });
habitSchema.index({ userId: 1, identityId: 1, isArchived: 1, _id: 1 });
const Habit = clusterConnection.model("Habit", habitSchema);
export default Habit;
