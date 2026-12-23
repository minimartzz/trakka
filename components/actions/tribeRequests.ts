"use server";
import { notificationsTable } from "@/db/schema/notifications";
import { requireTribeSuperAdmin } from "@/utils/auth";
import { db } from "@/utils/db";
import { createClient } from "@/utils/supabase/server";

export async function updateTribeRequests(
  groupId: string,
  tribeName: string,
  tribeImageUrl: string,
  requesterId: number,
  status: string,
) {
  try {
    await requireTribeSuperAdmin(groupId);
  } catch {
    return { success: false, message: "Unauthorized" };
  }

  try {
    const supabase = await createClient();
    const { data: claimed, error: rpcError } = await supabase.rpc(
      "approve_join_request",
      {
        p_req_id: requesterId,
        p_group_id: groupId,
        p_decision: status,
      },
    );

    if (rpcError) {
      console.error("approve_join_request RPC failed:", rpcError);
      return {
        success: false,
        message: "Failed to make change to user. Please try again later.",
      };
    }

    if (!claimed) {
      return {
        success: false,
        message: "This request has already been handled by another admin.",
      };
    }

    // Inform only the SuperAdmins in notifications
    await db.insert(notificationsTable).values({
      type: "tribe_join",
      data: {
        tribeName,
        tribeImageUrl,
        groupId,
        outcome: status,
      },
      isRead: false,
      profileId: requesterId,
    });

    return {
      success: true,
      message:
        status === "accept"
          ? "Successfully added user to the group!"
          : "Successfully rejected user request to join the group!",
    };
  } catch (error) {
    console.error("Failed to update tribe request: ", error);
    return {
      success: false,
      message: "Failed to make change to user. Please try again later.",
    };
  }
}
